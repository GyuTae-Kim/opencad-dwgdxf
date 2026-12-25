/**
 * 빠른 측정(MEASUREGEOM의 Quick — 776차)의 셈: 커서가 올라간 객체의 길이 · 반지름 · 각, 커서 양옆에 보이는 두 선 사이의 거리, 누른 자리를 둘러싼
 * 닫힌 자리의 넓이와 둘레.
 *
 * 커서를 움직일 때마다 도면을 모두 훑지 않는다. 커서에서 가로와 세로로 뻗는 반직선을 가까운 데서부터 두 배씩 넓혀 가며, 그 둘레의 가는 띠에 닿는
 * 객체만 상자 나무(neargeom.ts · snap-block.ts)로 찾고 처음 만난 데서 멈춘다. 맨 위의 객체와 블록 · 외부 참조 안의 객체가 한 길(snap-app.ts
 * lookPieces)로 모이므로, 도면층을 끄거나 잘라 보이지 않는 것에는 어디서도 재지 않는다. 배치에서 뷰포트 너머를 볼 때는 모형의 좌표로 셈한다
 *
 * 보는 것은 선 · 폴리선 · 원 · 호 · 타원 · 스플라인 · 구성선 · 광선이다(도움말: 치수와 해치 같은 주석은 재지 않는다)
 */
import { blockStamp } from '../core/blockstamp';
import { type ExpandBudget, expandBudget } from '../core/limits';
import type { CadDocument, Entity } from '../core/model';
import { hatchPathPieces } from '../edit/geom/bpoly';
import { type Piece, flattenPiece, pathLength, pathSignedArea, pieceAt, pieceLength3, pieceNearest, pieceSize, pieceTangent, subPiece } from '../edit/geom/curve';
import { intersectPieces } from '../edit/geom/intersect';
import { TAU, emptyBox, growBox } from '../edit/geom/math';
import { mapNurbs } from '../edit/geom/nurbs';
import { affinePiece } from '../edit/geom/placed';
import { type Curve, pieceToCurve } from '../edit/hatch/curves';
import { type Jamb, jambsOf } from '../edit/hatch/jambs';
import { type Enclosed, type Opening, enclosed } from '../edit/hatch/openings';
import { type Mat, identity, planarScale, withOcs } from '../geom/matrix';
import type { Rect } from './endless';
import { sideAt } from './measurepick';
import type { NearWork } from './neargeom';
import type { Picker } from './pick';
import { type EntityPiece, PlacedLong, type WallTest, cellPieces, coverOf, curveSlack, extentOfPiece, lookPieces, seenOn } from './snap-app';
import { onPiece } from './snap-inner';
import type { Pt } from './view';

/** 재는 도면: 맨 위의 것이거나 배치의 뷰포트 너머로 본 모형이다. 자리와 길이는 모두 그 도면의 것 */
export interface Scope {
  doc: CadDocument;
  /** 편집할 때마다 바뀌는 수(docstate.ts gen) */
  gen: number;
  picker: Picker;
  /** 화면에 보이는 네모 */
  view: Rect;
  /** 화면 1픽셀의 길이 */
  px: number;
  /** 커서가 객체에 올라간 것으로 보는 거리 */
  tol: number;
  /** 가로로 재는 방향(길이 1) */
  ax: Pt;
  /** 뷰포트 너머로 보이는 자리인지(없으면 네모 안이 모두 보인다) */
  shows?: (q: Pt) => boolean;
  /** 이것만 본다(방 면적표의 벽 — 778차). 없으면 보이는 것 모두 */
  walls?: WallTest;
  /** 보지 않을 맨 위 객체(방을 잴 때 근거의 나눈 선 — 798차) */
  skip?: (e: Entity) => boolean;
  /** 닫힌 자리를 찾을 때 벽 끝 사이의 열린 자리를 이 길이까지 막는다(openings.ts — 778차). near = 이 길이까지는 어림하고 더 긴 자리는 벽 끝이 확실할 때만(789차), cap = 두 줄 벽으로 보는 가장 두꺼운 벽 */
  closing?: { limit: number; near?: number; cap: number };
  /** 마구리 없이 끝난 두 줄 벽의 끝을 막고 찾는다(jambs.ts — 780차). cap = 두 줄 벽으로 보는 가장 두꺼운 벽, 단위를 모르면 null, all = 벽인지 확실하지 않은 끝도 막는다 */
  jambs?: { cap: number | null; all: boolean };
  /** 본 상자와 조각의 수(시험이 본다) */
  work?: NearWork;
}

/** 커서가 올라간 객체의 조각. 길이가 없는 것(구성선 · 광선)은 length가 null */
export interface Held {
  pc: Piece;
  length: number | null;
  /** 원과 호의 반지름 */
  r?: number;
  /** 호의 각 */
  sweep?: number;
  corners: Corner[];
}

/** 올라간 조각의 끝에서 이어진 것과 이루는 각(π보다 작다). a와 b는 그 모서리에서 뻗는 두 방향(길이 1) */
export interface Corner {
  at: Pt;
  a: Pt;
  b: Pt;
  angle: number;
  right: boolean;
}

/** 두 선 사이의 거리. slant = 가로세로가 아닌, 나란한 두 선(한 중심의 두 호) 사이의 수직 거리 */
export interface Gap {
  kind: 'x' | 'y' | 'slant';
  a: Pt;
  b: Pt;
  d: number;
}

/** 닫힌 자리: 바깥 고리와 그 안의 섬들 */
export interface Region {
  loops: Piece[][];
  /** 섬을 뺀 넓이와, 섬까지 더한 둘레 */
  a: number;
  per: number;
  /** 뺀 섬들의 넓이 */
  isles: number;
  /** 둘레에서 막은 열린 자리들(막을 때만) */
  openings?: Opening[];
  /** 둘레에서 막은 벽 끝들: 마구리가 없어 벽 속이 이 자리로 이어져 있었다 */
  jambs?: Opening[];
  /** 막지 않은 나란한 두 줄의 끝: 벽 속인지 알 수 없어 그 사이도 이 자리에 들었다 */
  doubts?: Opening[];
  /** 이 값을 믿을 수 없다. ends = 막은 벽 끝이 있는 자리에 알 수 없는 끝이 함께 있다, unit = 단위를 몰라 벽 끝처럼 보이는 것을 막지 않았다 */
  vague?: 'ends' | 'unit';
  /** 벽 끝을 막지 않고 찾은 자리(막았을 때만) */
  bare?: Region;
}

/** 놓은 조각을 외워 두는 곳. 도면을 고치면 비운다 */
export class Placed {
  private doc: CadDocument | null = null;
  private stamp = '';
  private long = new PlacedLong();
  private last: { x: EntityPiece; solid: Piece; length: number } | null = null;

  for({ doc, gen }: Pick<Scope, 'doc' | 'gen'>): PlacedLong {
    const now = `${gen} ${blockStamp(doc)}`;
    if (this.doc !== doc || this.stamp !== now) {
      [this.doc, this.stamp, this.long] = [doc, now, new PlacedLong()];
      this.last = null;
    }
    return this.long;
  }

  /** 놓인 평면에서 잰 조각과 그 길이. 같은 조각 위에서 커서를 움직이는 동안에는 다시 셈하지 않는다 */
  solid(x: EntityPiece, make: () => Piece): { solid: Piece; length: number } {
    if (!this.last || this.last.x.of?.e !== x.of?.e || this.last.x.of?.m.join() !== x.of?.m.join() || !same(this.last.x, x)) {
      const solid = make();
      this.last = { x, solid, length: pieceLength3(solid) };
    }
    return this.last;
  }
}

/** 한자리에서 펼치는 안쪽 객체의 수(snap-app.ts와 같다). 넘으면 띠를 더 가늘게 나눈다 */
const PARTS = 20_000;
/** 반직선의 첫 토막(픽셀) */
const FIRST = 16;
/** 마주 본 벽 끝을 찾을 거리: 가장 두꺼운 벽의 몇 배(400 mm면 6 m의 창까지) */
const FACING = 15;
/** 잰 자리의 둘레에서 벽 끝을 가르는 데 보는 거리: 가장 두꺼운 벽의 몇 배(jambs.ts가 옆벽을 보는 거리) */
const AROUND = 3;
/** 자리가 p에서 가로세로로 가장 멀리 뻗은 거리 */
const reachOf = ({ loops }: Region, p: Pt): number =>
  loops[0]!.reduce((m, pc) => ((b) => Math.max(m, b.maxX - p.x, p.x - b.minX, b.maxY - p.y, p.y - b.minY))(extentOfPiece(pc).box), 0);
/** 단위를 모르는 도면의 벽 두께 한도: 방의 한 변이 4 m에 가장 가까운 단위(mm · cm · m · 인치 · 피트)로 본다 */
export const guessCap = (a: number): number => {
  const far = (mm: number): number => Math.abs(Math.log((Math.sqrt(a) * mm) / 4000));
  return 400 / [1, 10, 1000, 25.4, 304.8].reduce((m, u) => (far(u) < far(m) ? u : m));
};
/** 막을 선을 곡선으로 */
const barsOf = ({ pts }: Jamb): Curve[] =>
  pts.slice(1).flatMap((b, i) => {
    const c = pieceToCurve({ k: 'line', a: pts[i]!, b });
    return c ? [Object.assign(c, { bridge: true })] : [];
  });
/** 좌표의 끝자리: 적힌 점과 셈의 반올림이 이만큼 어긋난다 */
const grain = (...q: readonly Pt[]): number => 2 ** -49 * q.reduce((m, p) => Math.max(m, Math.abs(p.x), Math.abs(p.y)), 0);
const along = (p: Pt, u: Pt, d: number): Pt => ({ x: p.x + u.x * d, y: p.y + u.y * d });
const turned = (u: Pt): Pt => ({ x: -u.y, y: u.x });
const back = (u: Pt): Pt => ({ x: -u.x, y: -u.y });
const cross = (a: Pt, b: Pt): number => a.x * b.y - a.y * b.x;
const dot = (a: Pt, b: Pt): number => a.x * b.x + a.y * b.y;
const full = (pc: Piece): boolean => (pc.k === 'arc' && Math.abs(pc.sw) >= TAU - 1e-9) || (pc.k === 'ell' && Math.abs(pc.dt) >= TAU - 1e-9);

interface Stop {
  q: Pt;
  d: number;
  x: EntityPiece;
}

/** p에서 u로 뻗은 반직선이 조각과 만나는 거리들(end까지). 셈은 p를 원점으로 옮겨 한다: 측량 좌표에서도 끝자리가 흔들리지 않게 */
function crossings(pc: Piece, p: Pt, u: Pt, end: number): number[] {
  if (pc.k !== 'line') return intersectPieces({ k: 'line', a: { x: 0, y: 0 }, b: { x: u.x * end, y: u.y * end } }, affinePiece(pc, [1, 0, 0, 1, -p.x, -p.y])).map((h) => h.t * end);
  const a = { x: pc.a.x - p.x, y: pc.a.y - p.y };
  const v = { x: pc.b.x - pc.a.x, y: pc.b.y - pc.a.y };
  const len = Math.hypot(v.x, v.y);
  if (!(len > 0)) return [];
  const near = grain(p, pc.a, pc.b);
  const den = cross(u, v);
  if (Math.abs(den) <= 1e-12 * len) {
    // 나란하다: 반직선 위에 놓였으면 가까운 끝에 닿는다
    if (Math.abs(cross(a, u)) > near) return [];
    return [pc.inf0 ? NaN : dot(a, u), pc.inf1 ? NaN : dot(a, u) + dot(v, u)];
  }
  const s = cross(a, u) / den;
  const off = near / len;
  return (pc.inf0 || s >= -off) && (pc.inf1 || s <= 1 + off) ? [cross(a, v) / den] : [];
}

/** 두 조각 사이의 거리가 어디서나 같은지: 나란한 두 선이거나 한 중심의 두 호 */
function facing(a: Piece, b: Piece): boolean {
  if (a.k === 'line' && b.k === 'line') {
    const [u, v] = [pieceTangent(a, 0), pieceTangent(b, 0)];
    return Math.abs(cross(u, v)) <= 1e-6;
  }
  return a.k === 'arc' && b.k === 'arc' && Math.hypot(a.c.x - b.c.x, a.c.y - b.c.y) <= 1e-6 * Math.max(a.r, b.r) + grain(a.c, b.c);
}

const same = (a: EntityPiece, b: EntityPiece): boolean => {
  if (a.handle !== b.handle || a.pc.k !== b.pc.k) return false;
  return [0, 0.5, 1].every((t) => {
    const [p, q] = [pieceAt(a.pc, t), pieceAt(b.pc, t)];
    return p.x === q.x && p.y === q.y;
  });
};

/** 한자리(커서)에서 재는 것 */
export class QuickLook {
  private readonly long: PlacedLong;

  constructor(
    private readonly s: Scope,
    private readonly kept: Placed,
  ) {
    this.long = kept.for(s);
  }

  /** 점들에서 저마다 reach 안의 네모에 닿는 보이는 객체의 조각 */
  private near(at: readonly Pt[], reach: number, budget: ExpandBudget): EntityPiece[] {
    const { doc, picker, work, walls, skip } = this.s;
    const r = reach + 4 * grain(...at);
    const rects = at.map((p): Rect => [p.x - r, p.y - r, p.x + r, p.y + r]);
    const hull: Rect = [Math.min(...rects.map((q) => q[0])), Math.min(...rects.map((q) => q[1])), Math.max(...rects.map((q) => q[2])), Math.max(...rects.map((q) => q[3]))];
    const out: EntityPiece[] = [];
    const take = (x: EntityPiece): void => {
      if (work) work.pieces++;
      const b = coverOf(x.pc);
      if (rects.some((q) => b.minX <= q[2] && b.maxX >= q[0] && b.minY <= q[3] && b.maxY >= q[1])) out.push(x);
    };
    for (const h of picker.touching(rects, work)) {
      const e = picker.entity(h);
      if (!e || skip?.(e)) continue;
      const own = lookPieces(doc, picker, e, { at, reach: r, ...(work ? { work } : {}) }, hull, budget, this.long, walls);
      own.items.forEach(take);
      if (own.cells.length) for (const p of at) cellPieces(own.cells, p, r, take);
    }
    return out;
  }

  private seen(x: EntityPiece, q: Pt): boolean {
    return seenOn(x, q) && (this.s.shows?.(q) ?? true);
  }

  /** p에서 u로 화면 밖까지의 거리 */
  private exit(p: Pt, u: Pt): number {
    const [x0, y0, x1, y1] = this.s.view;
    const to = (o: number, d: number, lo: number, hi: number): number => (d > 0 ? (hi - o) / d : d < 0 ? (lo - o) / d : Infinity);
    return Math.min(to(p.x, u.x, x0, x1), to(p.y, u.y, y0, y1));
  }

  /** p에서 u로 뻗은 반직선이 화면 안에서 처음 만나는 보이는 것 */
  private cast(p: Pt, u: Pt): Stop | null {
    const far = this.exit(p, u);
    for (let from = 0, to = FIRST * this.s.px; from < far; from = to, to *= 2) {
      const end = Math.min(to, far);
      for (let n = 4; ; n *= 4) {
        const half = (end - from) / n / 2;
        const budget: ExpandBudget = { left: PARTS, cut: false };
        let best: Stop | null = null;
        const spots = Array.from({ length: n }, (_, i) => along(p, u, from + half * (2 * i + 1)));
        for (const x of this.near(spots, half, budget))
          for (const d of crossings(x.pc, p, u, end)) {
            if (!(d > 0 && d <= end * (1 + 1e-12)) || (best && d >= best.d)) continue;
            const q = along(p, u, d);
            if (this.seen(x, q)) best = { q, d, x };
          }
        if (budget.cut && n < 256) continue;
        if (best) return best;
        break;
      }
    }
    return null;
  }

  /** 커서 양옆의 두 선 사이: 가로와 세로, 그리고 커서에 가까운 기운 선과 그것에 나란한 건너편 선 사이의 수직 거리 */
  gaps(p: Pt): Gap[] {
    const { ax } = this.s;
    const ay = turned(ax);
    const ends = ([['x', ax], ['y', ay]] as const).map(([kind, u]) => ({ kind, a: this.cast(p, back(u)), b: this.cast(p, u) }));
    const stops = ends.flatMap((q) => [q.a, q.b]).filter((q) => q !== null);
    const slant = stops.length ? this.slanted(p, Math.min(...stops.map((q) => q.d)) * (1 + 1e-9)) : null;
    const out: Gap[] = slant ? [{ kind: 'slant', a: slant[0].q, b: slant[1].q, d: slant[0].d + slant[1].d }] : [];
    for (const { kind, a, b } of ends) {
      if (!a || !b) continue;
      // 같은 두 선 사이를 비스듬히 잰 것은 수직 거리만 둔다
      if (slant && ((same(a.x, slant[0].x) && same(b.x, slant[1].x)) || (same(b.x, slant[0].x) && same(a.x, slant[1].x)))) continue;
      out.push({ kind, a: a.q, b: b.q, d: a.d + b.d });
    }
    return out;
  }

  /** reach 안의 기운 선 가운데 건너편에 나란한 것이 있는 가장 가까운 것 */
  private slanted(p: Pt, reach: number): [Stop, Stop] | null {
    const { ax } = this.s;
    const list: Stop[] = [];
    for (const x of this.near([p], reach, { left: PARTS, cut: false })) {
      if (x.pc.k !== 'line' && x.pc.k !== 'arc') continue;
      const { p: q, d, t } = pieceNearest(x.pc, p);
      if (!(d > 0) || d > reach || !this.seen(x, q)) continue;
      // 끝에서 가장 가까우면 수직이 아니다
      const u = { x: (p.x - q.x) / d, y: (p.y - q.y) / d };
      if (Math.abs(dot(u, pieceTangent(x.pc, t))) > 1e-6 + grain(p, q) / d || Math.min(Math.abs(dot(u, ax)), Math.abs(cross(u, ax))) < 1e-9) continue;
      list.push({ q, d, x });
    }
    list.sort((a, b) => a.d - b.d);
    for (const a of list.slice(0, 6)) {
      const u = { x: (p.x - a.q.x) / a.d, y: (p.y - a.q.y) / a.d };
      // 그 앞을 다른 선이 막으면 커서는 그 두 선 사이가 아니다
      const first = this.cast(p, back(u));
      if (first && first.d < a.d * (1 - 1e-9) - 4 * grain(p, a.q)) continue;
      const b = this.cast(p, u);
      if (b && facing(a.x.pc, b.x.pc)) return [a, b];
    }
    return null;
  }

  /** 커서가 올라간 조각. 없으면 null */
  under(p: Pt): EntityPiece | null {
    const { picker, tol } = this.s;
    const slack = curveSlack(picker, tol);
    let x: EntityPiece | null = null;
    let near = Infinity;
    for (const y of this.near([p], tol + slack, { left: PARTS, cut: false })) {
      const at = onPiece(picker, y.handle, y, p, tol, slack);
      // 같은 거리면 나중에 그린 것
      if (!at || !(this.s.shows?.(at.q) ?? true) || (x && at.d >= near + tol * 0.05)) continue;
      x = y;
      near = Math.min(at.d, near);
    }
    return x;
  }

  /** 커서가 올라간 객체. 없으면 null */
  held(p: Pt): Held | null {
    const x = this.under(p);
    if (!x) return null;
    const { pc } = x;
    if (pc.k === 'line' && (pc.inf0 || pc.inf1)) return { pc, length: null, corners: [] };
    const { solid, length } = this.kept.solid(x, () => this.solid(x, p));
    return {
      pc,
      length,
      ...(solid.k === 'arc' ? { r: solid.r, ...(full(pc) ? {} : { sweep: Math.abs(solid.sw) }) } : {}),
      corners: full(pc) ? [] : this.corners(x),
    };
  }

  /** 놓인 평면에서 잰 조각(기운 원의 반지름, 높이가 다른 두 끝의 길이): MEASUREGEOM의 반지름과 LIST가 말하는 값과 같다 */
  private solid({ pc, of, handle, by }: EntityPiece, p: Pt): Piece {
    const e = of?.e ?? this.s.picker.entity(handle)!;
    const own = of?.m ?? identity();
    // 겹친 참조 도면의 것은 놓은 Z를 모른다: 높이도 평면과 같은 배율로 놓인 것으로 본다
    const m: Mat = of?.flat ? Object.assign(own.slice(), { 10: planarScale(own) }) : own;
    const tall = e.type === 'LINE' || e.type === 'SPLINE' || e.type === 'ELLIPSE' || (e.type === 'POLYLINE' && e.kind === '3d');
    if (tall && e.type === 'POLYLINE') {
      // 꼭짓점이 많은 3D 폴리선을 커서마다 다시 놓지 않게 이 변만
      if (pc.k !== 'line' || m[2] || m[6]) return pc;
      return { ...pc, za: m[10]! * (pc.za ?? 0), zb: m[10]! * (pc.zb ?? 0) };
    }
    if (!tall) {
      const M = withOcs(m, e.extrusion);
      if (Math.abs(M[8]!) + Math.abs(M[9]!) <= 1e-12 * planarScale(M)) return pc.k === 'nurbs' ? { ...pc, n: mapNurbs(pc.n, (q) => ({ ...q, z: 0 })) } : pc;
    }
    return sideAt({ e, m, at: by ? { x: p.x - by.x, y: p.y - by.y } : p })?.pc ?? pc;
  }

  /** 조각의 두 끝에서 이어진 것과 이루는 각 */
  private corners(x: EntityPiece): Corner[] {
    const { pc } = x;
    const [x0, y0, x1, y1] = this.s.view;
    const out: Corner[] = [];
    for (const t of [0, 1]) {
      const at = pieceAt(pc, t);
      if (at.x < x0 || at.x > x1 || at.y < y0 || at.y > y1 || !this.seen(x, at)) continue;
      const join = 1e-7 * pieceSize(pc) + 2 ** 9 * grain(at);
      const outward = (q: Piece, end: number): Pt => (end ? back(pieceTangent(q, 1)) : pieceTangent(q, 0));
      const a = outward(pc, t);
      /** 끝에서 뻗는 다른 방향들: a에서 반시계로 잰 각 */
      const dirs: { b: Pt; turn: number; slop: number }[] = [];
      for (const y of this.near([at], join, { left: PARTS, cut: false })) {
        if (same(x, y) || !this.seen(y, at)) continue;
        const slop = 1e-7 + (4 * join) / Math.min(pieceSize(pc), pieceSize(y.pc) || join);
        const put = (b: Pt): void => {
          const turn = Math.atan2(cross(a, b), dot(a, b));
          dirs.push({ b, turn: turn < 0 ? turn + TAU : turn, slop });
        };
        const ends = [0, 1].filter((i) => !full(y.pc) && !(y.pc.k === 'line' && (i ? y.pc.inf1 : y.pc.inf0)) && Math.hypot(pieceAt(y.pc, i).x - at.x, pieceAt(y.pc, i).y - at.y) <= join);
        if (ends.length) for (const i of ends) put(outward(y.pc, i));
        else {
          const n = pieceNearest(y.pc, at);
          if (n.d > join) continue;
          const v = pieceTangent(y.pc, n.t);
          put(v);
          put(back(v));
        }
      }
      // 겹쳐 놓인 것과 곧게 이어진 것은 각이 아니다
      const kept = dirs.filter(({ turn, slop }) => turn > slop && turn < TAU - slop && Math.abs(turn - Math.PI) > slop).sort((q, w) => q.turn - w.turn);
      const seen: number[] = [];
      for (const [d, angle] of [[kept[0], kept[0]?.turn], [kept.at(-1), TAU - (kept.at(-1)?.turn ?? 0)]] as const) {
        if (!d || !(angle! < Math.PI) || seen.includes(d.turn)) continue;
        seen.push(d.turn);
        out.push({ at, a, b: d.b, angle: angle!, right: Math.abs(angle! - Math.PI / 2) <= Math.min(d.slop, 1e-5) });
      }
    }
    return out;
  }

  /** 누른 자리를 둘러싼 닫힌 자리. 화면 안에 모두 보이는 것만. 열렸거나 다 보이지 않으면 null */
  region(p: Pt, onCut?: () => void): Region | null {
    const { view, ax, closing } = this.s;
    const whole = Math.max(view[2] - p.x, p.x - view[0], view[3] - p.y, p.y - view[1]);
    // 어느 한쪽이라도 화면 끝까지 막는 것이 없으면 열린 자리다. 열린 자리를 막으면 그쪽으로도 닫힐 수 있다
    let half = 0;
    for (const u of [ax, back(ax), turned(ax), back(turned(ax))]) {
      const stop = this.cast(p, u);
      if (!stop && !closing) return null;
      half = Math.max(half, stop?.d ?? 0);
    }
    if (!half) half = whole / 64;
    // 막을 자리의 두 끝과, 그 끝을 늘인 길에 놓인 것까지
    const more = closing ? 2 * closing.limit : 0;
    const first = half * 1.25;
    for (half = first; ; half *= 2) {
      const curves = this.curvesNear(p, half + more);
      if (!curves) {
        onCut?.();
        return null;
      }
      const got = enclosed(curves, { x: 0, y: 0 }, closing && { ...closing, reach: half + more });
      if (got.found === 'on') return null;
      const plain = got.found && this.placed(got, p, half);
      // 네모 밖까지 뻗은 고리는 다시 찾는다: 밖의 선이 그 안을 가를 수 있다
      if (plain !== 'wide' && plain) return this.walled(p, first, plain === 'hidden' ? half : reachOf(plain, p), plain === 'hidden' ? null : plain);
      if (half >= whole) return this.walled(p, first, half, null);
    }
  }

  /** p 둘레의 네모에 닿는 보이는 조각들(도면의 자리). 자른 참조의 것은 보이는 토막만. 객체가 너무 많으면 null(방의 문과 창을 찾는 데 쓴다 — 787차) */
  beside(p: Pt, half: number): EntityPiece[] | null {
    const budget = expandBudget(this.s.doc.entityIndex.size);
    const out = this.near([p], half, budget).flatMap((x) => (x.shows || (x.pc.k === 'line' && (x.pc.inf0 || x.pc.inf1)) ? this.shownParts(x, p, half).map((pc) => ({ ...x, pc: affinePiece(pc, [1, 0, 0, 1, p.x, p.y]) })) : [x]));
    return budget.cut ? null : out;
  }

  /** p 둘레의 네모에 닿는 보이는 곡선들(p가 원점). 객체가 너무 많으면 null */
  private curvesNear(p: Pt, half: number): Curve[] | null {
    const budget = expandBudget(this.s.doc.entityIndex.size);
    const curves: Curve[] = [];
    for (const x of this.near([p], half, budget)) for (const pc of this.shownParts(x, p, half)) {
      const c = pieceToCurve(pc);
      if (c) curves.push(c);
    }
    return budget.cut ? null : curves;
  }

  /** 찾은 고리를 도면의 자리로. 네모 밖까지 뻗었으면 wide, 화면에 다 보이지 않으면 hidden */
  private placed({ found, openings }: Enclosed, p: Pt, half: number): Region | 'wide' | 'hidden' {
    if (!found || found === 'on') return 'hidden';
    const local = found.paths.map(hatchPathPieces);
    const box = emptyBox();
    const rim: Pt[] = [];
    for (const pc of local[0]!) for (const q of flattenPiece(pc, pieceSize(pc) * 1e-3)) {
      growBox(box, q.x, q.y);
      rim.push({ x: q.x + p.x, y: q.y + p.y });
    }
    if (Math.max(-box.minX, box.maxX, -box.minY, box.maxY) >= half * (1 - 1e-9)) return 'wide';
    return this.shownRing(rim) ? regionOf(local, p, openings) : 'hidden';
  }

  /**
   * 마구리 없이 끝난 벽 끝을 막고 다시 찾는다(780차). plain = 막지 않고 찾은 자리, half = 그 자리까지(없으면 화면 끝까지). 막은 끝이 둘레에 닿지 않으면 그대로 돌려준다.
   * 벽 끝이 뚫린 도면에서는 막지 않은 자리가 온 층의 벽 속으로 이어진다: first에서 두 배씩 넓혀, 막고 찾은 자리가 그 안에서 닫히면 거기서 그친다.
   * 막은 자리의 벽 끝과 그 건너편은 모두 그 자리에 닿아 있으므로 둘레의 조금 밖까지만 보면 된다. 일의 양: 걸음마다 곡선을 모아 벽 끝을 찾고 닫힌 자리를 한두 번 찾는다
   */
  private walled(p: Pt, first: number, half: number, plain: Region | null): Region | null {
    const { closing, jambs } = this.s;
    if (!jambs) return plain;
    // 단위를 모르면 방의 크기로 어림해 벽 끝이 있는지만 본다
    const cap = jambs.cap ?? (plain ? guessCap(plain.a) : 0);
    if (!cap) return plain;
    const more = Math.max(AROUND * cap, closing ? 2 * closing.limit : 0);
    for (let at = Math.min(first, half); ; at = Math.min(at * 2, half)) {
      const curves = this.curvesNear(p, at + more);
      if (!curves) return plain;
      const got = this.shut(p, curves, jambsOf(curves, cap, FACING * cap, at + more), at < half ? at : Infinity, at + more, plain);
      if (got !== 'wide') return got;
    }
  }

  /** 벽 끝들을 막고 찾은 자리. 네모(half) 안에서 닫히지 않으면 wide */
  private shut(p: Pt, curves: Curve[], ends: readonly Jamb[], half: number, reach: number, plain: Region | null): Region | null | 'wide' {
    const { closing } = this.s;
    const jambs = this.s.jambs!;
    const last = half === Infinity;
    if (!ends.length) return last ? plain : 'wide';
    const look = (list: readonly Jamb[]): { region: Region | null; met: Jamb[] } => {
      const of = new Map(list.flatMap((j) => barsOf(j).map((c) => [c, j] as const)));
      const got = enclosed([...curves, ...of.keys()], { x: 0, y: 0 }, closing && { ...closing, reach });
      const region = got.found && got.found !== 'on' ? this.placed(got, p, half) : null;
      return typeof region === 'string' || !region ? { region: null, met: [] } : { region, met: [...new Set([...got.rim].flatMap((c) => of.get(c) ?? []))] };
    };
    const at = (list: readonly Jamb[]): Opening[] => list.map((j) => j.pts.map((q) => ({ x: q.x + p.x, y: q.y + p.y })));
    const sure = jambs.all ? ends : ends.filter((j) => j.sure);
    const one = sure.length ? look(sure) : null;
    // 막을 선이 다 받지 못한 도형에 닿았으면 더 넓게 본다
    if (!last && (!one?.region || one.met.some((j) => j.part))) return 'wide';
    if (jambs.cap === null) return plain && one?.met.length ? { ...plain, doubts: at(one.met), vague: 'unit' } : plain;
    const region: Region | null = one?.region && (one.met.length || !plain) ? { ...one.region, ...(one.met.length ? { jambs: at(one.met), ...(plain ? { bare: plain } : {}) } : {}) } : plain;
    if (!region || sure.length === ends.length) return region;
    const maybe = look(ends).met.filter((j) => !sure.includes(j));
    if (!last && maybe.some((j) => j.part)) return 'wide';
    const doubts = at(maybe);
    return doubts.length ? { ...region, doubts, ...(region.jambs ? { vague: 'ends' as const } : {}) } : region;
  }

  /** 고리가 화면 안에 모두 보이는지 */
  private shownRing(rim: readonly Pt[]): boolean {
    const [x0, y0, x1, y1] = this.s.view;
    const pad = 1e-9 * Math.max(x1 - x0, y1 - y0) + grain({ x: x0, y: y0 }, { x: x1, y: y1 });
    return rim.every((q) => q.x >= x0 - pad && q.x <= x1 + pad && q.y >= y0 - pad && q.y <= y1 + pad && (this.s.shows?.(q) ?? true));
  }

  /** 조각에서 보이는 토막들(p를 원점으로 옮긴 좌표). 끝없는 선은 네모 둘레까지만 */
  private shownParts(x: EntityPiece, p: Pt, half: number): Piece[] {
    let pc = affinePiece(x.pc, [1, 0, 0, 1, -p.x, -p.y]);
    if (pc.k === 'line' && (pc.inf0 || pc.inf1 || x.shows)) {
      // 네모보다 조금 넓게 자른다
      const v = { x: pc.b.x - pc.a.x, y: pc.b.y - pc.a.y };
      const l2 = dot(v, v);
      const mid = -dot(pc.a, v) / l2;
      const reach = (2 * half) / Math.sqrt(l2);
      const [t0, t1] = [Math.max(pc.inf0 ? -Infinity : 0, mid - reach), Math.min(pc.inf1 ? Infinity : 1, mid + reach)];
      if (!(t1 > t0)) return [];
      const [a, b] = [along(pc.a, v, t0), along(pc.a, v, t1)];
      pc = { k: 'line', a, b };
    }
    const { shows } = x;
    if (!shows) return [pc];
    const at = (t: number): boolean => {
      const q = pieceAt(pc, t);
      return shows(q.x + p.x, q.y + p.y);
    };
    const n = 256;
    const out: Piece[] = [];
    let from = at(0) ? 0 : -1;
    for (let i = 0, on = from === 0; i < n; i++) {
      const next = at((i + 1) / n);
      if (next !== on) {
        let [u, v] = [i / n, (i + 1) / n];
        for (let k = 0; k < 50; k++) {
          const m = (u + v) / 2;
          if (at(m) === on) u = m;
          else v = m;
        }
        if (next) from = v;
        else out.push(subPiece(pc, from, u));
      }
      on = next;
      if (on && i === n - 1) out.push(from === 0 ? pc : subPiece(pc, from, 1));
    }
    return out;
  }
}

function regionOf(local: readonly Piece[][], p: Pt, openings: readonly Opening[]): Region {
  let [outer, isles, per] = [0, 0, 0];
  local.forEach((pieces, i) => {
    const path = { pieces, closed: true, z: 0 };
    const a = Math.abs(pathSignedArea(path));
    if (i) isles += a;
    else outer = a;
    per += pathLength(path);
  });
  return { loops: local.map((l) => l.map((pc) => affinePiece(pc, [1, 0, 0, 1, p.x, p.y]))), a: outer - isles, isles, per, ...(openings.length ? { openings: openings.map((o) => o.map((q) => ({ x: q.x + p.x, y: q.y + p.y }))) } : {}) };
}

/** 고리를 그릴 꺾은선 */
export function ringOf(pieces: readonly Piece[], tol: number): Pt[] {
  return pieces.flatMap((pc) => flattenPiece(pc, Math.max(tol, pieceSize(pc) * 1e-5)).slice(0, -1));
}

/** 점이 닫힌 자리 안인지(섬 안은 밖이다)를 답하는 셈. 여러 점을 볼 때 고리를 한 번만 편다 */
export function insideOf(r: Pick<Region, 'loops'>, tol: number): (p: Pt) => boolean {
  const rings = r.loops.map((l) => ringOf(l, tol));
  return (p) => {
    let on = false;
    for (const ring of rings)
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [a, b] = [ring[i]!, ring[j]!];
        if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) on = !on;
      }
    return on;
  };
}

/** 점이 닫힌 자리 안인지 */
export const within = (r: Region, p: Pt, tol: number): boolean => insideOf(r, tol)(p);
