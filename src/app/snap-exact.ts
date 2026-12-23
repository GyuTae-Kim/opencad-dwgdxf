/**
 * 교차점·수직·근처점 스냅의 정확한 형상(755차).
 *
 * 전에는 화면 장면의 선분(곡선을 꺾은선으로 그린 Float32 선분)으로 구했다(가상 교차점은 9차에 고침 — snap-app.ts). 그래서
 *  - 원·호·타원·스플라인과의 교차점이 곡선이 아니라 현 위에 놓였고(반지름 100인 원과 x = 37의 교점이 0.0016, 60 × 30 타원은 0.011 어긋남),
 *  - 원에 밖에서 내린 수선은 현이 꺾이는 자리마다 발이 없어 24방향 가운데 18곳에서 잡히지 않고, 잡힌 자리도 현의 발이라 0.89까지 어긋났으며,
 *  - 근처점이 원 안쪽의 현 위였다.
 *
 * 그려진 선분은 「무엇이 커서 근처에 보이는지」만 정한다: 선분의 두 끝이 놓인 곡선 조각(edit/geom/curve.ts)을 찾아 그 조각으로 셈하고,
 * 조각이 없는 것(문자 획·해치 무늬·치수 화살표·폭 있는 폴리선의 가장자리 …)은 전처럼 선분으로 셈한다. 그래서 끈 도면층·숨은 블록 부분에는
 * 전과 같이 잡히지 않는다.
 *
 * 크게 확대하면 화면의 꺾은선이 곡선에서 조준창보다 멀리 벗어난다(꺾은선의 공차는 도면 크기의 2/100,000). 그때는 꺾은선을 그만큼 넓게 찾고
 * (curveSlack·farSegments) 잡을지는 곡선 위의 점까지의 거리로 정한다. 눈에 보이는 꺾은선을 겨눈 것도 잡는다(drawnAt) — 756차.
 *
 * 커서를 움직일 때마다 돌므로, 교차점은 화면의 선분끼리 닿은 쌍만 셈하고 타원·스플라인은 그 자리에서 뉴턴으로 푼다
 * (곡선 쌍마다 온 곡선을 견주면 커서 둘레에 타원 60개가 있을 때 한 번에 0.27초).
 */
import type { CadDocument } from '../core/model';
import { type LinePiece, type Piece, pieceAt, pieceD1, pieceNearest, pieceSize } from '../edit/geom/curve';
import { intersectPieces } from '../edit/geom/intersect';
import type { Box } from '../edit/geom/math';
import { piecePeriodic, pieceD2 } from '../edit/geom/tangent';
import { type BoxTree, boxTree, pdfPiecesIn } from '../edit/pdfsnap';
import type { Picker } from './pick';
import { type EntityPiece, type Pieces, cellPieces, extentOfPiece, pickPieces, seenOn } from './snap-app';
import type { OverlayGeom, Pt } from './view';

interface Boxed extends EntityPiece {
  box: Box;
}

/** 커서 근처에 보이는 곡선 조각(정확한 형상)과 그 객체 */
export interface NearPiece extends EntityPiece {
  /** 그 조각을 그린 선분의 번호 */
  segs: number[];
  /** 선분마다 가운데의 매개변수 */
  ts: number[];
  /** 선분이 곡선에서 벗어난 거리(가장 큰 것, 선이면 끝의 어긋남) */
  sag: number;
  /** 핸들이 없는 것(PDF 밑그림의 선)이 놓인 평면의 Z */
  z?: (q: Pt) => number | undefined;
  box?: Box;
}

/** 커서 근처에 보이는 것 */
export interface NearShapes {
  pieces: NearPiece[];
  /** 조각이 없는 선분의 번호 */
  raw: number[];
  /** 같은 자리로 보는 거리 */
  eps: number;
}

/** 객체의 조각과 화면 선분의 끝이 어긋날 수 있는 거리 */
interface Shape {
  list: Boxed[];
  /** list 가운데 끝없는 선 */
  endless: Boxed[];
  fuzz: number;
  /** 다중 삽입의 칸을 더하기 전의 list */
  own: Boxed[];
}

/** 객체의 조각(형상 캐시와 수명이 같다 — 편집으로 형상을 다시 지으면 조각도 다시 짓는다). 다중 삽입이 든 것은 마지막으로 본 네모의 칸까지 담은 것도 */
const cache = new WeakMap<object, Shape & { cells: Pieces['cells']; at?: string; near?: Boxed[] }>();

/**
 * 화면 선분의 끝이 제자리에서 어긋날 수 있는 거리: 좌표를 객체 크기 2^n의 256배 칸의 가운데에서 잰 Float32로 두므로(render/displaylist.ts)
 * 축마다 2^(n − 17)까지 — 객체 크기의 1.5/100,000이다(756차 — 전에는 커서 좌표의 자릿수만 보아 크게 확대하면 조각을 찾지 못하고 현으로 셈했다.
 * 766차 — 그 뒤로도 커서 좌표의 250만분의 1을 함께 보아, 측량 좌표에서는 1만큼 떨어진 옆 선의 조각으로 셈했다). 크기에는 채운 면도 든다
 */
function fuzzOf({ segs, tris = [] }: OverlayGeom): number {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const v of [segs, tris])
    for (let i = 0; i + 1 < v.length; i += 2) {
      x0 = Math.min(x0, v[i]!);
      x1 = Math.max(x1, v[i]!);
      y0 = Math.min(y0, v[i + 1]!);
      y1 = Math.max(y1, v[i + 1]!);
    }
  // 반올림으로 단계가 하나 낮아지지 않게 조금 크게
  const size = Math.max(x1 - x0, y1 - y0) * 1.0001;
  return size > 0 && Number.isFinite(size) ? Math.SQRT2 * 2 ** (Math.ceil(Math.log2(size)) - 17) : 0;
}

/** 점 둘레의 네모: 외부 참조는 이 안에 닿는 것만 편다 */
type Rect = readonly [number, number, number, number];
const around = (p: Pt, d: number): Rect => [p.x - d, p.y - d, p.x + d, p.y + d];

function shapeOf(doc: CadDocument, picker: Picker, handle: string, r: Rect): Shape {
  const drawn = picker.drawnNear(handle, r);
  // 끝없는 선을 네모로 자른 토막은 어긋남의 셈에 넣지 않는다(그림에서 멀리 있으면 크기가 커진다)
  const geo = drawn.finite ?? drawn;
  let shape = cache.get(geo);
  if (!shape) {
    const e = picker.entity(handle);
    const found: Pieces = { items: [], cells: [] };
    if (e) pickPieces(doc, picker, e, r, found);
    const list = found.items.map(boxed);
    shape = { list, endless: list.filter(isEndless), cells: found.cells, fuzz: fuzzOf(geo), own: list };
    cache.set(geo, shape);
  }
  if (!shape.cells.length) return shape;
  // 766차: 다중 삽입은 그 네모에 오는 칸의 조각만(전에는 첫 칸의 조각뿐이라 다른 칸은 화면의 꺾은선으로 셈했다)
  const key = r.join();
  if (shape.at !== key) {
    const near = shape.list.slice();
    cellPieces(shape.cells, { x: (r[0] + r[2]) / 2, y: (r[1] + r[3]) / 2 }, (r[2] - r[0]) / 2, (x) => void near.push(boxed(x)));
    shape.at = key;
    shape.near = near;
  }
  return { list: shape.near!, endless: shape.near!.filter(isEndless), fuzz: shape.fuzz, own: shape.list };
}

const isEndless = ({ pc }: Boxed): boolean => pc.k === 'line' && !!(pc.inf0 || pc.inf1);

/**
 * 점이 끝없는 선 위에 있는지. 그 선은 double로 자르므로(app/endless.ts) 셈의 반올림만큼만 어긋난다. 조각은 방향을 1만큼 떨어진 두 점으로 적어 기준점
 * 좌표의 반올림이 방향에 든다: 기준점에서 멀수록 그만큼 넉넉히(측량 좌표에서 3000 떨어지면 1e-6)
 */
function onEndless(pc: Piece, q: Pt): boolean {
  const { p, d } = pieceNearest(pc, q);
  const o = (pc as LinePiece).a;
  const away = Math.abs(p.x - o.x) + Math.abs(p.y - o.y);
  return d <= 1e-14 * (1 + Math.abs(p.x) + Math.abs(p.y) + away) + 1e-15 * away * (Math.abs(o.x) + Math.abs(o.y));
}

const boxed = (f: EntityPiece): Boxed => ({ ...f, box: extentOfPiece(f.pc).box });

/** 조각을 이만큼 넘게 지닌 객체는 상자 나무로 찾는다: 커서를 움직일 때마다 블록의 조각을 모두 훑지 않게 */
const MANY = 64;
const trees = new WeakMap<Boxed[], { tree: BoxTree; items: Boxed[]; lines: Boxed[] }>();
/** 조각을 모두 덮는 상자(타원 · 스플라인의 box는 꺾은선의 것이라 곡선이 크기의 1/10,000까지 나간다) */
function cover({ pc, box }: Boxed): Box {
  const pad = pc.k === 'ell' || pc.k === 'nurbs' ? pieceSize(pc) * 1.1e-4 : 0;
  return pad ? { minX: box.minX - pad, minY: box.minY - pad, maxX: box.maxX + pad, maxY: box.maxY + pad } : box;
}

/** 객체의 조각 가운데 점 p에서 reach 안의 네모에 상자가 닿는 것(끝없는 선은 모두). 상자를 본 수는 work에 더한다 */
export function piecesNear(doc: CadDocument, picker: Picker, handle: string, p: Pt, reach: number, work?: { boxes: number }): EntityPiece[] {
  const r = around(p, reach);
  const { list, own } = shapeOf(doc, picker, handle, r);
  const near = (b: Boxed): boolean => {
    if (work) work.boxes++;
    const { minX, minY, maxX, maxY } = cover(b);
    return minX <= r[2] && maxX >= r[0] && minY <= r[3] && maxY >= r[1];
  };
  if (own.length <= MANY) return list.filter(near);
  let known = trees.get(own);
  if (!known) {
    const items = own.filter((b) => !isEndless(b));
    trees.set(own, (known = { tree: boxTree(items.length, (i) => cover(items[i]!)), items, lines: own.filter(isEndless) }));
  }
  const { ids, seen } = pdfPiecesIn(known.tree, r, Infinity);
  if (work) work.boxes += seen;
  return [...ids.sort((a, b) => a - b).map((i) => known.items[i]!), ...known.lines, ...list.slice(own.length).filter(near)];
}

/** 조각으로 셈하는 객체 */
const SHAPED = new Set(['LINE', 'CIRCLE', 'ARC', 'ELLIPSE', 'SPLINE', 'LWPOLYLINE', 'POLYLINE', 'INSERT']);

/** 조각을 그린 꺾은선이 벗어날 수 있는 거리: 원은 적어도 8조각이라 반지름의 0.08배를 넘지 않는다. 선은 끝의 어긋남(fuzz)뿐 */
function slackOf(pc: Piece, slack: number): number {
  if (pc.k === 'line') return 0;
  if (pc.k === 'arc') return Math.min(slack, 0.08 * pc.r);
  return pc.k === 'ell' ? Math.min(slack, 0.08 * Math.max(Math.hypot(pc.u.x, pc.u.y), Math.hypot(pc.v.x, pc.v.y))) : slack;
}

/** 조준창 밖이지만 꺾은선이 벗어난 만큼 안에 있는 객체 */
export function farCurves(picker: Picker, p: Pt, aperture: number, slack: number): string[] {
  const near = new Set(picker.candidates(p.x, p.y, aperture).map((c) => c.handle));
  const out: string[] = [];
  for (const { handle } of picker.candidates(p.x, p.y, aperture + slack)) if (!near.has(handle) && SHAPED.has(picker.entity(handle)?.type ?? '')) out.push(handle);
  return out.slice(0, 200);
}

/** 조준창 밖이지만 꺾은선이 벗어난 만큼 안에 있는 객체의 선분을 segs·owners에 더한다(segmentsNear가 준 것 뒤에) */
export function farSegments(doc: CadDocument, picker: Picker, p: Pt, aperture: number, slack: number, segs: number[], owners: string[]): void {
  if (owners.length * 4 !== segs.length) return;
  const limit = segs.length + 800 * 4;
  const r = around(p, aperture + slack);
  for (const { handle } of picker.candidates(p.x, p.y, aperture + slack)) {
    if (!SHAPED.has(picker.entity(handle)?.type ?? '')) continue;
    const { segs: s, seen = s.length } = picker.drawnNear(handle, r);
    const far: [number, number][] = [];
    for (let i = 0; i + 3 < seen; i += 4) {
      const d = gap(p.x, p.y, s[i]!, s[i + 1]!, s[i + 2]!, s[i + 3]!);
      if (d > aperture && d <= aperture + slack) far.push([i, d]);
    }
    if (!far.length) continue;
    const { list, fuzz } = shapeOf(doc, picker, handle, r);
    let reach = 0;
    for (const b of list) reach = Math.max(reach, slackOf(b.pc, slack));
    for (const [i, d] of far)
      if (list.length && d <= aperture + reach + fuzz && segs.length < limit) {
        segs.push(s[i]!, s[i + 1]!, s[i + 2]!, s[i + 3]!);
        owners.push(handle);
      }
  }
}

/** 객체의 곡선 조각에서 p까지 거리(곡선이 없으면 Infinity). reach는 외부 참조를 펴 볼 둘레 */
export function curveDistance(doc: CadDocument, picker: Picker, handle: string, p: Pt, reach: number): number {
  let d = Infinity;
  for (const { pc } of shapeOf(doc, picker, handle, around(p, reach)).list) if (pc.k !== 'line') d = Math.min(d, pieceNearest(pc, p).d);
  return d;
}

/** 곡선 위의 점 q가 그려진 자리(가장 가까운 꺾은선 위). 꺾은선이 벗어날 수 있는 거리 안에 없으면 null */
export function drawnAt(picker: Picker, handle: string, q: Pt, slack: number): Pt | null {
  const { segs: s, seen = s.length } = picker.drawnNear(handle, around(q, slack));
  let best: Pt | null = null;
  let bd = slack;
  for (let i = 0; i + 3 < seen; i += 4) {
    const dx = s[i + 2]! - s[i]!;
    const dy = s[i + 3]! - s[i + 1]!;
    const l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((q.x - s[i]!) * dx + (q.y - s[i + 1]!) * dy) / l2)) : 0;
    const v = { x: s[i]! + dx * t, y: s[i + 1]! + dy * t };
    const d = Math.hypot(q.x - v.x, q.y - v.y);
    if (d > bd) continue;
    bd = d;
    best = v;
  }
  return best;
}

/** 선분(segmentsNear의 결과)을 조각으로 바꾼다 */
export function nearShapes(doc: CadDocument, picker: Picker, segs: readonly number[], owners: readonly string[], p: Pt, aperture: number): NearShapes {
  const n = segs.length / 4;
  const eps = aperture * 0.05;
  const out: NearShapes = { pieces: [], raw: [], eps };
  const at = new Map<Boxed, NearPiece>();
  // 선분은 조각의 차례로 온다: 앞에서 찾은 조각부터 본다(꼭짓점이 많은 폴리선에서 선분마다 모든 조각을 훑지 않게)
  let of = '';
  let list: Boxed[] = [];
  let endless: Boxed[] = [];
  let fuzz = 0;
  let from = 0;
  for (let i = 0; i < n; i++) {
    const a = { x: segs[i * 4]!, y: segs[i * 4 + 1]! };
    const b = { x: segs[i * 4 + 2]!, y: segs[i * 4 + 3]! };
    const handle = owners.length === n ? owners[i]! : '';
    if (handle !== of) {
      of = handle;
      ({ list, endless, fuzz } = handle ? shapeOf(doc, picker, handle, around(p, aperture)) : { list: [], endless: [], fuzz: 0 });
      from = 0;
    }
    // 현의 끝은 곡선 위에 있다(Float32 반올림만큼만 어긋난다)
    const pad = Math.max(eps, fuzz);
    // 끝없는 선의 토막은 제 선과 꼭 맞는다: 블록의 다른 선이 어긋남(pad)보다 가까이 나란해도 섞이지 않게 먼저 찾는다(767차)
    let best: Boxed | null = endless.find(({ pc }) => onEndless(pc, a) && onEndless(pc, b)) ?? null;
    let bd = pad;
    let t = best ? pieceNearest(best.pc, p).t : 0;
    for (let j = best ? list.length : 0, k = from; j < list.length; j++, k = k + 1 < list.length ? k + 1 : 0) {
      const { pc, box, shows } = list[k]!;
      if (endless.length && !shows && isEndless(list[k]!)) continue;
      if (Math.min(a.x, b.x) < box.minX - pad || Math.max(a.x, b.x) > box.maxX + pad || Math.min(a.y, b.y) < box.minY - pad || Math.max(a.y, b.y) > box.maxY + pad) continue;
      const na = pieceNearest(pc, a);
      const nb = pieceNearest(pc, b);
      const d = Math.max(na.d, nb.d);
      if (d > bd) continue;
      bd = d;
      best = list[k]!;
      from = k;
      // 닫힌 곡선의 이음매를 넘는 현
      const wrap = piecePeriodic(pc) && Math.abs(na.t - nb.t) > 0.5 ? 1 : 0;
      t = (na.t + nb.t + wrap) / 2;
      if (!isEndless(best)) t %= 1;
      if (d <= fuzz) break;
    }
    if (!best) {
      out.raw.push(i);
      continue;
    }
    let np = at.get(best);
    if (!np) {
      np = { pc: best.pc, handle, segs: [], ts: [], sag: pad, ...(best.trail !== undefined ? { trail: best.trail } : {}), ...(best.shows ? { shows: best.shows } : {}) };
      at.set(best, np);
      out.pieces.push(np);
    }
    np.segs.push(i);
    np.ts.push(t);
    if (best.pc.k !== 'line') {
      const q = pieceAt(best.pc, t);
      np.sag = Math.max(np.sag, Math.hypot(q.x - (a.x + b.x) / 2, q.y - (a.y + b.y) / 2));
    }
  }
  return out;
}

/**
 * 조각 위의 근처점. 자른(XCLIP) 것이면 보이는 부분에서 가장 가까운 점: 조각의 가장 가까운 점이 경계 밖이면 화면에 남은 선분에서 찾는다
 * (761차 — 전에는 잘려 보이지 않는 자리가 근처점이 되었다)
 */
export function nearestSeen(segs: readonly number[], A: NearPiece, p: Pt): Pt {
  const q = pieceNearest(A.pc, p).p;
  if (seenOn(A, q)) return q;
  let best = q;
  let bd = Infinity;
  for (const i of A.segs) {
    const x0 = segs[i * 4]!;
    const y0 = segs[i * 4 + 1]!;
    const dx = segs[i * 4 + 2]! - x0;
    const dy = segs[i * 4 + 3]! - y0;
    const l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - x0) * dx + (p.y - y0) * dy) / l2)) : 0;
    const d = Math.hypot(x0 + dx * t - p.x, y0 + dy * t - p.y);
    if (d >= bd) continue;
    bd = d;
    best = { x: x0 + dx * t, y: y0 + dy * t };
  }
  return pieceNearest(A.pc, best).p;
}

/** 끝없는 쪽에는 끝이 없다: 구성선의 기준점은 끝이 아니다(767차) */
const isEnd = (pc: Piece, t: number): boolean => !piecePeriodic(pc) && ((Math.abs(t) < 1e-9 && !(pc.k === 'line' && pc.inf0)) || (Math.abs(1 - t) < 1e-9 && !(pc.k === 'line' && pc.inf1)));

/** 점과 선분의 거리 */
export function gap(x: number, y: number, x0: number, y0: number, x1: number, y1: number): number {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / l2)) : 0;
  return Math.hypot(x - x0 - dx * t, y - y0 - dy * t);
}

/** 선분 i와 j가 pad 안으로 만나는지 */
function touching(s: readonly number[], i: number, j: number, pad: number): boolean {
  const ax = s[i * 4]!;
  const ay = s[i * 4 + 1]!;
  const bx = s[i * 4 + 2]!;
  const by = s[i * 4 + 3]!;
  const cx = s[j * 4]!;
  const cy = s[j * 4 + 1]!;
  const dx = s[j * 4 + 2]!;
  const dy = s[j * 4 + 3]!;
  if (Math.max(ax, bx) < Math.min(cx, dx) - pad || Math.min(ax, bx) > Math.max(cx, dx) + pad || Math.max(ay, by) < Math.min(cy, dy) - pad || Math.min(ay, by) > Math.max(cy, dy) + pad) return false;
  const side = (px: number, py: number, qx: number, qy: number, x: number, y: number): number => (qx - px) * (y - py) - (qy - py) * (x - px);
  if (side(ax, ay, bx, by, cx, cy) * side(ax, ay, bx, by, dx, dy) <= 0 && side(cx, cy, dx, dy, ax, ay) * side(cx, cy, dx, dy, bx, by) <= 0) return true;
  return gap(ax, ay, cx, cy, dx, dy) <= pad || gap(bx, by, cx, cy, dx, dy) <= pad || gap(cx, cy, ax, ay, bx, by) <= pad || gap(dx, dy, ax, ay, bx, by) <= pad;
}

/** 두 조각이 만나는 점: 매개변수 t0·u0에서 뉴턴. 만나지 않으면 null */
function meet(A: Piece, t0: number, B: Piece, u0: number): { p: Pt; t: number; u: number } | null {
  const fit = (pc: Piece, t: number): number => {
    if (piecePeriodic(pc)) return ((t % 1) + 1) % 1;
    const { inf0, inf1 } = pc.k === 'line' ? pc : {};
    return Math.min(inf1 ? Infinity : 1, Math.max(inf0 ? -Infinity : 0, t));
  };
  let t = t0;
  let u = u0;
  for (let i = 0; i < 40; i++) {
    const P = pieceAt(A, t);
    const Q = pieceAt(B, u);
    const D = pieceD1(A, t);
    const E = pieceD1(B, u);
    const det = E.x * D.y - D.x * E.y;
    if (Math.abs(det) <= 1e-14 * Math.hypot(D.x, D.y) * Math.hypot(E.x, E.y)) break;
    const rx = Q.x - P.x;
    const ry = Q.y - P.y;
    const dt = (E.x * ry - E.y * rx) / det;
    const du = (D.x * ry - D.y * rx) / det;
    t = fit(A, t + dt);
    u = fit(B, u + du);
    if (Math.abs(dt) + Math.abs(du) < 1e-14) break;
  }
  const P = pieceAt(A, t);
  const Q = pieceAt(B, u);
  return Math.hypot(P.x - Q.x, P.y - Q.y) <= 1e-9 * Math.max(1, Math.abs(P.x), Math.abs(P.y)) ? { p: P, t, u } : null;
}

/** 식으로 풀리는 쌍(선·원호끼리, 선과 타원). 나머지는 뉴턴 */
const closed = (A: Piece, B: Piece): boolean => A.k !== 'nurbs' && B.k !== 'nurbs' && (A.k === 'line' || B.k === 'line' || (A.k === 'arc' && B.k === 'arc'));

/** 화면의 선분 i와 j가 만나는 점(닿기만 하면 null) */
function drawnCross(s: readonly number[], i: number, j: number): Pt | null {
  const ax = s[i * 4]!;
  const ay = s[i * 4 + 1]!;
  const dx = s[i * 4 + 2]! - ax;
  const dy = s[i * 4 + 3]! - ay;
  const ex = s[j * 4 + 2]! - s[j * 4]!;
  const ey = s[j * 4 + 3]! - s[j * 4 + 1]!;
  const det = dx * ey - dy * ex;
  if (!det) return null;
  const wx = s[j * 4]! - ax;
  const wy = s[j * 4 + 1]! - ay;
  const t = (wx * ey - wy * ex) / det;
  const u = (wx * dy - wy * dx) / det;
  return t < 0 || t > 1 || u < 0 || u > 1 ? null : { x: ax + dx * t, y: ay + dy * t };
}

/** 교점마다 그것이 그려진 자리: 화면의 선분끼리 만난 점 가운데 그 교점에 가장 가까운 것(다른 교점에 더 가까우면 null) */
export function drawnCrossings(segs: readonly number[], A: NearPiece, B: NearPiece, hits: readonly Pt[]): (Pt | null)[] {
  const out: (Pt | null)[] = hits.map(() => null);
  for (const i of A.segs)
    for (const j of B.segs) {
      const v = drawnCross(segs, i, j);
      if (!v) continue;
      const d = (q: Pt) => Math.hypot(q.x - v.x, q.y - v.y);
      let k = 0;
      for (let h = 1; h < hits.length; h++) if (d(hits[h]!) < d(hits[k]!)) k = h;
      const old = out[k];
      if (hits.length && (!old || d(hits[k]!) < Math.hypot(hits[k]!.x - old.x, hits[k]!.y - old.y))) out[k] = v;
    }
  return out;
}

/** 두 조각의 교점(두 조각의 끝끼리 만나는 자리는 이어진 꼭짓점이라 뺀다). 화면의 선분이 닿은 자리만 */
export function crossings(segs: readonly number[], A: NearPiece, B: NearPiece, eps: number): Pt[] {
  const [a, b] = [A.box, B.box];
  if (a && b && (a.minX > b.maxX + eps || b.minX > a.maxX + eps || a.minY > b.maxY + eps || b.minY > a.maxY + eps)) return [];
  const pad = eps + 1.5 * (A.sag + B.sag);
  const exact = closed(A.pc, B.pc);
  const out: Pt[] = [];
  for (let i = 0; i < A.segs.length; i++)
    for (let j = 0; j < B.segs.length; j++) {
      if (!touching(segs, A.segs[i]!, B.segs[j]!, pad)) continue;
      if (exact)
        return intersectPieces(A.pc, B.pc)
          .filter((h) => !(isEnd(A.pc, h.t) && isEnd(B.pc, h.u)))
          .map((h) => h.p);
      const h = meet(A.pc, A.ts[i]!, B.pc, B.ts[j]!);
      if (h && !(isEnd(A.pc, h.t) && isEnd(B.pc, h.u)) && !out.some((q) => Math.hypot(q.x - h.p.x, q.y - h.p.y) <= eps * 1e-3)) out.push(h.p);
    }
  return out;
}

/** 스스로 만나는 스플라인: 떨어진 두 현이 만난 자리의 정확한 교점 */
export function selfCrossings(segs: readonly number[], A: NearPiece): Pt[] {
  const out: Pt[] = [];
  if (A.pc.k !== 'nurbs') return out;
  for (let i = 0; i < A.segs.length; i++)
    for (let j = i + 1; j < A.segs.length; j++) {
      if (!touching(segs, A.segs[i]!, A.segs[j]!, 0)) continue;
      const h = meet(A.pc, A.ts[i]!, A.pc, A.ts[j]!);
      if (h && Math.abs(h.t - h.u) > 1e-6 && !(isEnd(A.pc, h.t) && isEnd(A.pc, h.u))) out.push(h.p);
    }
  return out;
}

/** 조각이 없는 선분을 선 조각으로 */
export function rawPiece(segs: readonly number[], i: number, handle: string): NearPiece & { pc: LinePiece } {
  return { pc: { k: 'line', a: { x: segs[i * 4]!, y: segs[i * 4 + 1]! }, b: { x: segs[i * 4 + 2]!, y: segs[i * 4 + 3]! } }, handle, segs: [i], ts: [0.5], sag: 0 };
}

/**
 * 기준점에서 조각에 내린 수선의 발(곡선 범위 안). 타원·스플라인은 커서의 가장 가까운 점에서 찾아간 것과, ts(커서 둘레의 현이 놓인 매개변수) 사이에 있는 것
 * (772차 — 전에는 앞의 것뿐이라, 거기서 조준창 밖의 다른 발로 가 버리면 조준창 안의 발을 잡지 못했다)
 */
export function perpendicularFeet(pc: Piece, base: Pt, cursor: Pt, ts: readonly number[] = []): Pt[] {
  if (pc.k === 'line') {
    const dx = pc.b.x - pc.a.x;
    const dy = pc.b.y - pc.a.y;
    const l2 = dx * dx + dy * dy;
    if (l2 < 1e-24) return [];
    const t = ((base.x - pc.a.x) * dx + (base.y - pc.a.y) * dy) / l2;
    return (t < 0 && !pc.inf0) || (t > 1 && !pc.inf1) ? [] : [pieceAt(pc, t)];
  }
  if (pc.k === 'arc') {
    const l = Math.hypot(base.x - pc.c.x, base.y - pc.c.y);
    // 중심에서는 모든 반지름이 수직이다
    if (!(l > 1e-12 * pc.r)) return [pieceNearest(pc, cursor).p];
    const u = { x: ((base.x - pc.c.x) / l) * pc.r, y: ((base.y - pc.c.y) / l) * pc.r };
    return [
      { x: pc.c.x + u.x, y: pc.c.y + u.y },
      { x: pc.c.x - u.x, y: pc.c.y - u.y },
    ].filter((q) => pieceNearest(pc, q).d <= 1e-9 * Math.max(1, pc.r));
  }
  // g(t) = (P − base)·D1 의 근(가까운 쪽·먼 쪽 수선 모두)
  const from = [pieceNearest(pc, cursor).t];
  const side = (t: number): number => {
    const [P, D] = [pieceAt(pc, t), pieceD1(pc, t)];
    return (P.x - base.x) * D.x + (P.y - base.y) * D.y;
  };
  const mids = [...ts].sort((a, b) => a - b);
  for (let i = 1, g = mids.length > 1 ? side(mids[0]!) : 0; i < mids.length; i++) {
    const h = side(mids[i]!);
    if (g * h < 0) from.push((mids[i - 1]! + mids[i]!) / 2);
    g = h;
  }
  const out: Pt[] = [];
  for (const t of from) {
    const q = footNear(pc, base, t);
    if (q && !out.some((o) => Math.hypot(o.x - q.x, o.y - q.y) <= 1e-9 * (1 + Math.abs(q.x) + Math.abs(q.y)))) out.push(q);
  }
  return out;
}

/** 매개변수 t에서 뉴턴으로 찾아간 수선의 발 */
function footNear(pc: Piece, base: Pt, t: number): Pt | null {
  const periodic = piecePeriodic(pc);
  for (let i = 0; i < 40; i++) {
    const P = pieceAt(pc, t);
    const D = pieceD1(pc, t);
    const E = pieceD2(pc, t);
    const w = { x: P.x - base.x, y: P.y - base.y };
    const dg = D.x * D.x + D.y * D.y + w.x * E.x + w.y * E.y;
    if (!dg) return null;
    const dt = Math.max(-0.05, Math.min(0.05, -(w.x * D.x + w.y * D.y) / dg));
    t += dt;
    if (Math.abs(dt) < 1e-15) break;
  }
  if (periodic) t = ((t % 1) + 1) % 1;
  if (!(t >= -1e-9 && t <= 1 + 1e-9)) return null;
  const q = pieceAt(pc, Math.min(1, Math.max(0, t)));
  const D = pieceD1(pc, Math.min(1, Math.max(0, t)));
  const w = { x: q.x - base.x, y: q.y - base.y };
  return Math.abs(w.x * D.x + w.y * D.y) <= 1e-6 * Math.hypot(w.x, w.y) * Math.hypot(D.x, D.y) ? q : null;
}
