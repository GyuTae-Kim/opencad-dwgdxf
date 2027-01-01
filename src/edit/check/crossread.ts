/**
 * 도면끼리 맞는지 보려고 도면 하나에서 읽는 것(여러 도면 점검 CHECKSET — 809차): 꼴 안에 적은 부호와 참조 기호, 부호나 도면 번호의 열이 있는 표, 상세의 제목. 워커에서 돌고 고치지 않는다.
 * 무엇이 어긋나는지는 app/crosscheck.ts가 여러 도면의 것을 모아 정한다. AutoCAD에 같은 기능이 없어 모두 정한 것이다.
 *  - 부호: 닫힌 꼴(동그라미 · 타원 · 세모부터 열두모까지)의 안에 적은 짧은 글, 또는 글자와 수로 된 홑글. 블록과 풀린 것이 같다. 꼴 하나에 글이 둘이면 위에서 아래로 두 칸이다(번호와 종류, 번호와 도면)
 *  - 표: 머리글로 안다. 표 객체와 선으로 그린 표가 같다. 머리글이 위에 있는 표와 왼쪽에 있는 표(부호마다 세로로 적은 창호표)를 읽는다. 선이 없는 표(810차)는 머리글이 위에 있는 것만 — opentable.ts
 *  - 다중 삽입 안의 부호는 칸마다 하나다(810차)
 *  - 표의 칸과 범례 안의 부호는 그렇다고 표시한다: 센 것에 넣지 않는다
 *  - 모형의 것은 그것을 보이는 배치들의 것이다. 테두리가 여럿인 모형은 테두리마다 한 장이다
 * 일의 양: 객체를 몇 번 훑고, 글마다 그 곁의 꼴만, 표의 칸마다 그 줄에 걸친 선만 본다
 */
import { isCircuitMark, isElevMark, isTileMark } from '../elev/name';
import type { CadDocument, Entity, Vec2, ViewportEntity } from '../../core/model';
import { MODEL_SPACE, tableKey } from '../../core/model';
import { layoutViewports } from '../../app/paperinfo';
import { findSheets } from '../batch/modelsheets';
import { type Rect, type Word, Plane, SheetInk } from '../batch/titleplane';
import type { TitleRow } from '../batch/titles';
import { numbered } from '../batch/titletags';
import type { Box } from '../compare/sets';
import { planView } from '../dim/viewlink';
import { type Affine, affApply, affLin } from '../geom/math';
import { planProj } from '../geom/ocs';
import { isLegendTitle, legendsIn } from '../legend';
import { isShown } from '../nested';
import { type BoxTree, boxTree, climb } from '../pdfsnap';
import { isLayoutBlock } from '../session';
import { chordRuns } from '../symbol/chords';
import { insideViewport, modelToPaper, vpScale } from '../viewtools/vpsync';
import { type HeadRole, headRole, markKey } from './crosswords';
import { openTable } from './opentable';

/** 도면 한 장: 배치 하나나, 모형의 테두리 하나나, 모형 전체 */
export interface SheetFact {
  space: string;
  /** 배치 이름. 모형은 빈 글 */
  place: string;
  /** 모형의 테두리면 그 안의 표제란(TitleRow.handle). 아니면 null: 그 공간에 놓인 표제란의 것이다 */
  title: string | null;
}
/** round 동그라미 · oval 타원 · poly3 ~ poly12 다각형 · text 꼴 없는 홑글 */
export type Shape = 'round' | 'oval' | 'text' | `poly${number}`;
export interface TagFact {
  /** 놓인 공간과, 그것을 보이는 장들(sheets의 차례). 앞의 것이 먼저다 */
  space: string;
  on: number[];
  shape: Shape;
  /** 위에서 아래로, 왼쪽에서 오른쪽으로 */
  parts: string[];
  tops: string[];
  box: Box;
  /** 표의 칸이나 범례 안의 것 */
  in?: 'table' | 'legend';
  /** 꼭 겹쳐 그린 같은 것의 수(자신은 빼고) */
  twins: number;
  /** 글이 겹쳐 읽지 못한 것 */
  vague?: true;
  /** 꼴에서 바깥으로 뻗은 선들: 방향(라디안)과 길이(꼴의 반지름의 배) */
  tails: { a: number; long: number }[];
  /** 가운데와 반지름(놓인 공간의 단위) */
  c: Vec2;
  r: number;
}
/** 표의 칸 하나. at = 고칠 글 자리(글이 하나일 때) */
export interface CellFact {
  text: string;
  at?: string;
  box: Box;
  /** 이 칸이 덮은 줄의 수: 합친 칸은 여러 줄이 나눠 쓴다 */
  wide?: true;
}
export interface TableFact {
  space: string;
  on: number[];
  tops: string[];
  /** 위에 적은 제목 */
  name: string;
  heads: { text: string; role: HeadRole | null }[];
  /** 줄마다 머리글의 차례대로. 읽지 못한 칸은 null */
  rows: (CellFact | null)[][];
  box: Box;
}
/** 상세나 단면의 제목 */
export interface HeadFact {
  space: string;
  on: number[];
  /** 번호와, 아래 칸에 적은 도면(없으면 빈 글) */
  no: string;
  back: string;
  title: string;
  tops: string[];
  box: Box;
}
/** 글에 적은 참조: 「3/A-501」 「A-501 참조」 */
export interface NoteFact {
  space: string;
  on: number[];
  text: string;
  top: string;
  box: Box;
}
export interface CrossFacts {
  sheets: SheetFact[];
  tags: TagFact[];
  tables: TableFact[];
  heads: HeadFact[];
  notes: NoteFact[];
}

/** 꼴의 반지름은 글자 높이의 이 배까지 */
const [WIDE, LEAST] = [9, 0.45];
/** 부호로 볼 글의 길이 */
const LONG = 14;
const dist = (p: Vec2, q: Vec2): number => Math.hypot(p.x - q.x, p.y - q.y);

interface Ring {
  shape: Shape;
  c: Vec2;
  /** 가운데에서 가장 먼 데와 가장 가까운 변까지 */
  r: number;
  r0: number;
  /** 다각형의 귀들. 동그라미와 타원은 없다 */
  pts: Vec2[] | null;
  box: Box;
  /** 타원의 켤레 반지름 */
  axes?: [Vec2, Vec2];
  top: string;
}
const boxOf = (pts: readonly Vec2[]): Box => pts.reduce((b, p) => ({ minX: Math.min(b.minX, p.x), minY: Math.min(b.minY, p.y), maxX: Math.max(b.maxX, p.x), maxY: Math.max(b.maxY, p.y) }), { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });

/** 닫힌 꺾은선을 꼴로. 한 줄에 놓인 귀는 빼고, 열두모까지. 잘게 나눈 것은 동그라미다 */
export function ringOf(all: readonly Vec2[], top: string): Ring | null {
  const pts = all.filter((p, i) => dist(p, all[(i + 1) % all.length]!) > 0);
  if (pts.length >= 16) {
    const [run] = chordRuns(pts.map((a, i) => ({ a, b: pts[(i + 1) % pts.length]!, layer: '' })));
    return run && run.of.length === pts.length ? { shape: 'round', c: run.c, r: run.r, r0: run.r, pts: null, box: { minX: run.c.x - run.r, minY: run.c.y - run.r, maxX: run.c.x + run.r, maxY: run.c.y + run.r }, top } : null;
  }
  const bends = pts.filter((p, i) => {
    const [o, n] = [pts.at(i - 1)!, pts[(i + 1) % pts.length]!];
    const [ux, uy, vx, vy] = [p.x - o.x, p.y - o.y, n.x - p.x, n.y - p.y];
    return Math.abs(ux * vy - uy * vx) > 0.02 * Math.hypot(ux, uy) * Math.hypot(vx, vy);
  });
  if (bends.length < 3 || bends.length > 12) return null;
  const box = boxOf(bends);
  const c = { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
  const r0 = bends.reduce((m, p, i) => ((q) => Math.min(m, Math.abs((q.x - p.x) * (c.y - p.y) - (q.y - p.y) * (c.x - p.x)) / dist(p, q)))(bends[(i + 1) % bends.length]!), Infinity);
  return { shape: `poly${bends.length}`, c, r: bends.reduce((m, p) => Math.max(m, dist(p, c)), 0), r0, pts: bends, box, top };
}
const inside = (g: Ring, p: Vec2): boolean => {
  if (g.axes) {
    const [u, v] = g.axes;
    const d = u.x * v.y - u.y * v.x;
    const [x, y] = [p.x - g.c.x, p.y - g.c.y];
    return ((x * v.y - y * v.x) / d) ** 2 + ((y * u.x - x * u.y) / d) ** 2 < 1;
  }
  if (!g.pts) return dist(p, g.c) < g.r;
  let on = false;
  g.pts.forEach((a, i) => {
    const b = g.pts!.at(i - 1)!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) on = !on;
  });
  return on;
};

/** 공간 하나의 닫힌 꼴들 */
function ringsIn(ink: SheetInk): Ring[] {
  const out: Ring[] = [];
  const arcs = new Map<string, { c: Vec2; r: number; sum: number; top: string }>();
  const round = (c: Vec2, r: number, top: string): void => void out.push({ shape: 'round', c, r, r0: r, pts: null, box: { minX: c.x - r, minY: c.y - r, maxX: c.x + r, maxY: c.y + r }, top });
  const arc = (c: Vec2, r: number, sweep: number, top: string): void => {
    const k = [c.x, c.y, r].map((v) => (v / r).toFixed(3)).join();
    const had = arcs.get(k);
    if (had) had.sum += sweep;
    else arcs.set(k, { c, r, sum: sweep, top });
  };
  ink.walk((e, m, top) => {
    /** 원의 가운데와 두 반지름을 옮긴다 */
    const bent = (q: Affine, c: Vec2, u: Vec2, v: Vec2, sweep: number): void => {
      const [p, a, b] = [affApply(q, c), affLin(q, u), affLin(q, v)];
      const [ra, rb] = [Math.hypot(a.x, a.y), Math.hypot(b.x, b.y)];
      if (!(ra > 0) || !(rb > 0) || ![p.x, p.y].every(Number.isFinite)) return;
      if (Math.abs(ra - rb) < 0.02 * ra && Math.abs(a.x * b.x + a.y * b.y) < 0.02 * ra * rb) return sweep > 2 * Math.PI - 1e-6 ? round(p, ra, top) : arc(p, ra, sweep, top);
      if (sweep < 2 * Math.PI - 1e-6) return;
      const [w, h] = [Math.hypot(a.x, b.x), Math.hypot(a.y, b.y)];
      out.push({ shape: 'oval', c: p, r: Math.max(ra, rb), r0: Math.min(ra, rb), pts: null, axes: [a, b], box: { minX: p.x - w, minY: p.y - h, maxX: p.x + w, maxY: p.y + h }, top });
    };
    if (e.type === 'CIRCLE' || e.type === 'ARC') {
      const q = ((n) => (n ? [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]] : m))(planProj(e.extrusion, e.center.z)) as Affine;
      const sweep = e.type === 'CIRCLE' ? 2 * Math.PI : ((((e.endAngle - e.startAngle) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) || 2 * Math.PI;
      bent(q, e.center, { x: e.radius, y: 0 }, { x: 0, y: e.radius }, sweep);
    } else if (e.type === 'ELLIPSE') {
      const u = e.majorAxis;
      const up = e.extrusion && e.extrusion.z < 0 ? -1 : 1;
      bent(m, e.center, u, { x: -u.y * e.ratio * up, y: u.x * e.ratio * up }, Math.abs(e.endParam - e.startParam) || 2 * Math.PI);
    } else if (e.type === 'LWPOLYLINE' || (e.type === 'POLYLINE' && e.kind === '2d')) {
      const n = e.verts.length / 3;
      const at = (i: number): Vec2 => affApply(m, affApply(planProj(e.extrusion, 0), { x: e.verts[i * 3]!, y: e.verts[i * 3 + 1]! }));
      const bulge = (i: number): number => (e.type === 'LWPOLYLINE' ? (e.verts[i * 3 + 2] ?? 0) : (e.bulges?.[i] ?? 0));
      const shut = e.type === 'LWPOLYLINE' ? e.closed : !!(e.flags & 1);
      if (n < 2 || n > 400) return;
      const pts = Array.from({ length: n }, (_, i) => at(i));
      const back = !shut && n > 3 && dist(pts[0]!, pts.at(-1)!) <= 1e-6 * dist(pts[0]!, pts[1]!);
      if (!shut && !back) return;
      if (back) pts.pop();
      const curved = pts.map((_, i) => bulge(i));
      if (curved.every((b) => !b)) return void ((g) => g && out.push(g))(ringOf(pts, top));
      // 불룩한 토막으로만 된 동그라미: 토막마다의 가운데가 같다
      const cs = pts.map((p, i) => {
        const [q, b] = [pts[(i + 1) % pts.length]!, curved[i]!];
        const k = (1 - b * b) / (4 * b);
        const flip = m[0] * m[3] - m[1] * m[2] < 0 ? -1 : 1;
        return b ? { x: (p.x + q.x) / 2 - flip * k * (q.y - p.y), y: (p.y + q.y) / 2 + flip * k * (q.x - p.x) } : null;
      });
      const c = cs[0];
      if (c && cs.every((x) => x && dist(x, c) < 0.02 * dist(c, pts[0]!))) round(c, dist(c, pts[0]!), top);
    }
  });
  for (const a of arcs.values()) if (Math.abs(a.sum - 2 * Math.PI) < 0.02) round(a.c, a.r, a.top);
  return out;
}

/** 글의 가운데와, 차지한 네모 */
export function middleOf(w: Word): Vec2 {
  const [c, s] = [Math.cos(w.dir), Math.sin(w.dir)];
  const lines = w.text.split('\n').length - 1;
  const [u, v] = [w.left + w.w / 2, w.first - (lines * (5 / 3) * w.h) / 2];
  return { x: w.x + u * c - v * s, y: w.y + u * s + v * c };
}
const wordBox = (w: Word): Box => {
  const [m, c, s] = [middleOf(w), Math.abs(Math.cos(w.dir)), Math.abs(Math.sin(w.dir))];
  const [x, y] = [w.w / 2, (w.h * (1 + (w.text.split('\n').length - 1) * (5 / 3))) / 2];
  return { minX: m.x - x * c - y * s, minY: m.y - x * s - y * c, maxX: m.x + x * c + y * s, maxY: m.y + x * s + y * c };
};

/** 꼴의 변일 수 있는 선들만(x0, y0, x1, y1이 이어진다): most보다 짧고, 두 끝이 다 다른 선의 끝에 닿았다. 한쪽 끝이 떠 있는 지시선과 배선은 빠진다 */
function sidesOf(segs: Float64Array, most: number, tol: number): Float64Array {
  const own: number[] = [];
  for (let k = 0; k < segs.length; k += 4) if (Math.hypot(segs[k + 2]! - segs[k]!, segs[k + 3]! - segs[k + 1]!) <= most) own.push(k);
  const cells = new Map<number, number[]>();
  const keyOf = (x: number, y: number): number => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) | 0;
  const cell = (v: number): number => Math.floor(v / tol);
  for (const k of own) for (const e of [k, k + 2]) ((i) => ((l) => (l ? void l.push(e) : void cells.set(i, [e])))(cells.get(i)))(keyOf(cell(segs[e]!), cell(segs[e + 1]!)));
  // 열쇠가 겹쳐도 자리를 다시 보므로 답은 같다
  const meets = (e: number): boolean => {
    const [x, y, k] = [segs[e]!, segs[e + 1]!, e - (e % 4)];
    for (let i = cell(x) - 1; i <= cell(x) + 1; i++) for (let j = cell(y) - 1; j <= cell(y) + 1; j++) for (const o of cells.get(keyOf(i, j)) ?? []) if (o - (o % 4) !== k && Math.abs(segs[o]! - x) <= tol && Math.abs(segs[o + 1]! - y) <= tol) return true;
    return false;
  };
  return Float64Array.from(own.filter((k) => meets(k) && meets(k + 2)).flatMap((k) => [segs[k]!, segs[k + 1]!, segs[k + 2]!, segs[k + 3]!]));
}
/** 글을 두른 낱낱의 선들에서 닫힌 다각형을 찾는다: 분해한 육각형이다. 사방으로 가장 가까운 선들이 귀에서 만나야 한다 */
function looseRing(p: Vec2, reach: number, segs: Float64Array, tree: BoxTree): { lines: number[]; pts: Vec2[] } | null {
  const at = (i: number): [Vec2, Vec2] => [{ x: segs[i * 4]!, y: segs[i * 4 + 1]! }, { x: segs[i * 4 + 2]!, y: segs[i * 4 + 3]! }];
  // 꼴을 지나가는 벽과 축은 꼴의 변보다 길다
  const near = climb(tree, (x0, y0, x1, y1) => x0 <= p.x + reach && x1 >= p.x - reach && y0 <= p.y + reach && y1 >= p.y - reach, Infinity)!.filter((i) => dist(...at(i)) < 2 * reach);
  const got = seenRing(p, reach, near, at);
  if (got || near.length < 4) return got;
  // 지시선이나 단면선의 끝이 귀를 살짝 뚫고 들어온 것: 끝이 글을 향하고 다른 선에 닿은 선을 빼고 한 번 더 본다(810차)
  const tol = 0.05 * reach;
  const tail = (i: number): boolean => {
    const [a, b] = at(i);
    const [tip, far] = dist(a, p) <= dist(b, p) ? [a, b] : [b, a];
    if (dist(far, p) < reach || (far.x - tip.x) * (p.x - tip.x) + (far.y - tip.y) * (p.y - tip.y) > 0) return false;
    return near.some((j) => j !== i && at(j).some((q) => dist(q, tip) <= tol));
  };
  const rest = near.filter((i) => !tail(i));
  return rest.length < near.length ? seenRing(p, reach, rest, at) : null;
}
function seenRing(p: Vec2, reach: number, near: readonly number[], at: (i: number) => [Vec2, Vec2]): { lines: number[]; pts: Vec2[] } | null {
  if (near.length < 3) return null;
  const tol = 0.03 * reach;
  const seen: number[] = [];
  for (let k = 0; k < 36; k++) {
    const a = ((k + 0.37) * Math.PI) / 18;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    let [best, d] = [-1, reach];
    for (const i of near) {
      const [q, r] = at(i);
      const [ex, ey] = [r.x - q.x, r.y - q.y];
      const den = c * ey - s * ex;
      if (Math.abs(den) < 1e-12 * (Math.abs(ex) + Math.abs(ey))) continue;
      const t = ((q.x - p.x) * ey - (q.y - p.y) * ex) / den;
      const u = ((q.x - p.x) * s - (q.y - p.y) * c) / den;
      if (t > 0 && t < d && u >= -1e-6 && u <= 1 + 1e-6) [best, d] = [i, t];
    }
    if (best < 0) return null;
    if (seen.at(-1) !== best) seen.push(best);
  }
  if (seen.length > 1 && seen[0] === seen.at(-1)) seen.pop();
  if (seen.length < 3 || seen.length > 12 || new Set(seen).size !== seen.length) return null;
  const pts: Vec2[] = [];
  for (const [k, i] of seen.entries()) {
    const [[a, b], [q, r]] = [at(i), at(seen[(k + 1) % seen.length]!)];
    const den = (b.x - a.x) * (r.y - q.y) - (b.y - a.y) * (r.x - q.x);
    if (!den) return null;
    const t = ((q.x - a.x) * (r.y - q.y) - (q.y - a.y) * (r.x - q.x)) / den;
    const x = { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
    const [one, two] = [Math.min(dist(x, a), dist(x, b)) <= tol, Math.min(dist(x, q), dist(x, r)) <= tol];
    // 두 선이 다 지나가는 귀는 격자의 칸이다. 가로지른 줄(두 칸으로 나눈 꼴)의 끝은 한 선의 끝이면 된다
    if (!one && !two) return null;
    pts.push(x);
  }
  return { lines: seen, pts };
}

const MARK = /^[\p{L}]{1,4}[\s.\-_]?\d{1,4}[\p{L}]?(?:[-.]\d{1,3})?$|^\d{1,3}[\s.\-_]?\p{L}{1,4}$/u;
const NOTE = /참조|참고|상세|SEE\b|REFER|\bREF\b|\bDWG\b|\bDET/i;
const CALL = /(?:^|[^\d/])(?:\d{1,3}|[A-Z]{1,2}\d?)\s*\/\s*[A-Z]{1,4}[-. ]?\d{1,4}/i;
const SCALED = /1\s*[:/]\s*\d|SCALE|축척|^S\s*[=:]|N\.?T\.?S|縮尺|比例|MASSSTAB/i;
const HEADED = /^(?:상세도?|단면도?|입면도?|DETAIL|DET\.|SECTION|SEC\.|ELEVATION|ELEV\.|詳細図?|断面図?|立面図?|详图|剖面图?|DETAIL|SCHNITT|ANSICHT)\s*[-.:#]?\s*([A-Z]{1,2}\d?|\d{1,3})(?:\s*[-~]\s*\1\s*['’′]?)?(?=$|[\s:.)(])/i;
const PAIRED = /^([A-Z]{1,2}\d?|\d{1,2})\s*(?:[-~–]\s*\1\s*['’′]?)?\s*(?:단면|상세|SECTION|DETAIL|断面|剖面|詳細|详图|SCHNITT)/i;

/** 일의 양은 위에 적었다. rows = 표제란의 줄들(readTitles) */
export function readCross(doc: CadDocument, rows: readonly TitleRow[]): CrossFacts {
  const out: CrossFacts = { sheets: [], tags: [], tables: [], heads: [], notes: [] };
  const tabs = [...doc.layouts].filter((l) => tableKey(l.blockName) !== MODEL_SPACE && doc.blocks.has(tableKey(l.blockName))).sort((a, b) => a.tabOrder - b.tabOrder);
  const views: { sheet: number; v: ViewportEntity }[] = [];
  const layoutSheet = new Map<string, number>();
  for (const l of tabs) {
    const key = tableKey(l.blockName);
    layoutSheet.set(key, out.sheets.push({ space: key, place: l.name, title: null }) - 1);
    for (const v of layoutViewports(doc, l)) if (planView(v) && vpScale(v) > 0 && isShown(doc, v)) views.push({ sheet: layoutSheet.get(key)!, v });
  }
  // 모형: 테두리마다 한 장. 표제란이 하나거나 없으면 모형 전체가 한 장이다
  const own = rows.filter((r) => !r.inBlock && !r.place && numbered(r));
  const frames = own.length > 1 ? findSheets(doc, [], rows).sheets.filter((s) => s.sure) : [];
  const whole = out.sheets.push({ space: MODEL_SPACE, place: '', title: null }) - 1;
  const framed = frames.map((f) => ({ f, sheet: out.sheets.push({ space: MODEL_SPACE, place: '', title: f.title }) - 1 }));
  const sheetsOf = (space: string, p: Vec2): number[] => {
    if (space !== MODEL_SPACE) return [layoutSheet.get(space)!];
    const at = framed.find(({ f }) => f.corners.every((a, i) => ((b) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) >= 0)(f.corners[(i + 1) % 4]!)));
    if (at) return [at.sheet];
    const seen = [...new Set(views.flatMap(({ sheet, v }) => (insideViewport(v, modelToPaper(v, p)) ? [sheet] : [])))];
    return seen.length ? seen : [whole];
  };
  const uses = new Map<string, number>();
  for (const space of [...doc.blocks.keys()].filter(isLayoutBlock)) {
    if (space !== MODEL_SPACE && !layoutSheet.has(space)) continue;
    const ink = new SheetInk(doc, space, uses, true);
    if (ink.words.length) readSpace(doc, space, ink, sheetsOf, out);
  }
  return out;
}

function readSpace(doc: CadDocument, space: string, ink: SheetInk, sheetsOf: (space: string, p: Vec2) => number[], out: CrossFacts): void {
  const list: readonly Entity[] = doc.blocks.get(space)!.entities.filter((e) => isShown(doc, e));
  // 앱이 넣은 전개도의 부호는 평면의 문과 창이 아니고(819차), 회로의 번호는 실의 이름이나 축이 아니다(822차)
  const words = ink.words.filter((w) => !w.dead && w.text.trim() && !((e) => isElevMark(e) || isTileMark(e) || isCircuitMark(e))(doc.entityIndex.get(w.top)));
  const segs = ink.segments();

  // --- 표 -----------------------------------------------------------------------
  const tables = tablesIn(words, segs);
  for (const { turn: _t, rect: _r, ...t } of tables.list) out.tables.push({ space, on: sheetsOf(space, { x: (t.box.minX + t.box.maxX) / 2, y: (t.box.minY + t.box.maxY) / 2 }), ...t });

  // --- 꼴 -----------------------------------------------------------------------
  const rings = ringsIn(ink);
  const ringTree = boxTree(rings.length, (i) => rings[i]!.box);
  const lines = segs.length / 4;
  // 글자의 크기가 섞여 있으면 가장 큰 짧은 글까지
  const sizes = words.flatMap((w) => (w.text.length <= LONG ? [w.h] : [])).sort((a, b) => a - b);
  const sides = sizes.length ? sidesOf(segs, 2 * WIDE * sizes[Math.floor(0.98 * (sizes.length - 1))]!, 0.1 * sizes[sizes.length >> 1]!) : new Float64Array(0);
  const sideTree = boxTree(sides.length / 4, (i) => ({ minX: Math.min(sides[i * 4]!, sides[i * 4 + 2]!), minY: Math.min(sides[i * 4 + 1]!, sides[i * 4 + 3]!), maxX: Math.max(sides[i * 4]!, sides[i * 4 + 2]!), maxY: Math.max(sides[i * 4 + 1]!, sides[i * 4 + 3]!) }));
  /** 꼴마다 든 글들 */
  const held = new Map<Ring, Word[]>();
  const loose: { w: Word; got: NonNullable<ReturnType<typeof looseRing>> }[] = [];
  const bare: Word[] = [];
  const legend = legendsIn(doc, list, true);
  const keyed = new Set(list.filter((e) => legend.has(e)).map((e) => e.handle));
  // 꼴 없이 글로만 적은 범례: 제목이 든 가장 작은 네모. 도면의 3분의 1보다 넓으면 테두리다
  const areaOf = (b: Box): number => (b.maxX - b.minX) * (b.maxY - b.minY);
  const extent = areaOf(boxOf(words.map(middleOf)));
  const keys = words.flatMap((w): Ring[] => {
    if (!isLegendTitle(w.text)) return [];
    const p = middleOf(w);
    const own = rings.filter((g) => g.pts && areaOf(g.box) * 3 < extent && g.r > 4 * w.h && inside(g, p) && words.some((o) => o !== w && inside(g, middleOf(o)))).sort((a, b) => a.r - b.r)[0];
    return own ? [own] : [];
  });
  for (const w of words) {
    const text = w.text.trim();
    // 아래 칸의 줄표는 「이 도면」이라는 뜻이다
    const short = text.length <= LONG && /[\p{L}\d]|^[-–—]+$/u.test(text);
    if (!short) {
      if ((NOTE.test(text) && /\d/.test(text)) || CALL.test(text)) out.notes.push({ space, on: sheetsOf(space, middleOf(w)), text, top: w.top, box: wordBox(w) });
      continue;
    }
    const p = middleOf(w);
    const most = WIDE * w.h;
    const hits = climb(ringTree, (x0, y0, x1, y1) => x0 <= p.x && x1 >= p.x && y0 <= p.y && y1 >= p.y, Infinity)!;
    let best: Ring | null = null;
    for (const i of hits) {
      const g = rings[i]!;
      if (g.r <= most && g.r >= LEAST * Math.max(w.w, w.h) && (!best || g.r < best.r) && inside(g, p)) best = g;
    }
    if (best) ((l) => (l ? void l.push(w) : void held.set(best!, [w])))(held.get(best));
    else {
      const got = sides.length ? looseRing(p, Math.max(6 * w.h, 1.2 * w.w), sides, sideTree) : null;
      if (got) loose.push({ w, got });
      else bare.push(w);
    }
  }
  // 낱낱의 선으로 두른 것: 한 줄을 나눠 쓴 두 칸은 한 꼴이다
  const taken = new Set<number>();
  loose.forEach((x, i) => {
    if (taken.has(i)) return;
    const [group, sides] = [[x], new Set(x.got.lines)];
    const same = (a: readonly number[], b: readonly number[]): boolean => a.length === b.length && a.every((k) => b.includes(k));
    let pts = x.got.pts;
    loose.forEach((y, k) => {
      if (k <= i || taken.has(k) || dist(middleOf(x.w), middleOf(y.w)) > 6 * x.w.h) return;
      const both = y.got.lines.filter((n) => sides.has(n));
      if (same(x.got.lines, y.got.lines)) (taken.add(k), group.push(y));
      else if (group.length === 1 && both.length >= 1 && both.length <= 3) {
        // 나눠 쓴 줄의 두 끝이 두 칸에 다 있으면 그 줄이 가른 것이다
        const shared = x.got.pts.filter((p) => y.got.pts.some((q) => dist(p, q) < 0.2 * x.w.h));
        if (shared.length !== 2) return;
        const c = { x: (shared[0]!.x + shared[1]!.x) / 2, y: (shared[0]!.y + shared[1]!.y) / 2 };
        pts = [...x.got.pts, ...y.got.pts.filter((p) => !shared.some((q) => dist(p, q) < 0.2 * x.w.h))].sort((a, b) => Math.atan2(a.y - c.y, a.x - c.x) - Math.atan2(b.y - c.y, b.x - c.x));
        taken.add(k);
        group.push(y);
      }
    });
    const g = ringOf(pts, x.w.top);
    if (g) held.set(g, group.map((q) => q.w));
    else for (const q of group) bare.push(q.w);
  });

  // --- 부호 ----------------------------------------------------------------------
  const near = (a: Vec2, b: Vec2, d: number): boolean => Math.abs(a.x - b.x) <= d && Math.abs(a.y - b.y) <= d;
  const made: TagFact[] = [];
  const cells = new Map<string, TagFact[]>();
  const put = (t: Omit<TagFact, 'twins' | 'on' | 'space' | 'tails' | 'in'>, twins = 0): void => {
    const w = Math.max(t.r, 1e-9);
    const [i, j] = [Math.floor(t.c.x / w / 2), Math.floor(t.c.y / w / 2)];
    const key = (x: number, y: number): string => `${t.parts.map(markKey).join('\n')}|${x},${y}`;
    // 꼭 겹쳐 그린 것은 하나다
    for (const x of [i - 1, i, i + 1]) for (const y of [j - 1, j, j + 1]) for (const o of cells.get(key(x, y)) ?? []) if (o.shape === t.shape && near(o.c, t.c, 0.25 * t.r)) return void (o.twins++, o.tops.push(...t.tops.filter((h) => !o.tops.includes(h))));
    const at = tables.has(t.c) ? 'table' : t.tops.some((h) => keyed.has(h)) || keys.some((g) => inside(g, t.c)) ? 'legend' : null;
    const tag: TagFact = { ...t, space, on: sheetsOf(space, t.c), twins, tails: [], ...(at ? { in: at } : {}) };
    made.push(tag);
    cells.set(key(i, j), [...(cells.get(key(i, j)) ?? []), tag]);
  };
  for (const [g, ws] of held) {
    const { dir } = ws[0]!;
    const [c, s] = [Math.cos(dir), Math.sin(dir)];
    const at = (w: Word): { u: number; v: number } => ((p) => ({ u: p.x * c + p.y * s, v: p.y * c - p.x * s }))(middleOf(w));
    // 꼭 겹친 같은 글은 한 번만
    const mine = ws.filter((w, i) => !ws.slice(0, i).some((o) => markKey(o.text) === markKey(w.text) && near(middleOf(o), middleOf(w), 0.25 * w.h)));
    const lines = mine.flatMap((w) => w.text.split('\n').flatMap((t, k) => (t.trim() ? [{ w, t: t.trim(), u: at(w).u, v: at(w).v - k * 1.6 * w.h, h: w.h }] : [])));
    lines.sort((a, b) => (Math.abs(a.v - b.v) > 0.5 * Math.min(a.h, b.h) ? b.v - a.v : a.u - b.u));
    // 넷 넘게 든 것은 방의 이름표나 표의 칸이다
    if (!lines.length || lines.length > 3) continue;
    const vague = mine.some((w, i) => mine.slice(0, i).some((o) => near(middleOf(o), middleOf(w), 0.45 * Math.min(o.h, w.h)) || (Math.abs(at(o).v - at(w).v) < 0.5 * w.h && Math.abs(at(o).u - at(w).u) < 0.35 * (o.w + w.w) / 2)));
    put({ shape: g.shape, parts: lines.map((l) => l.t), tops: [...new Set([g.top, ...mine.map((w) => w.top)])], box: g.box, c: g.c, r: g.r, ...(vague ? { vague: true } : {}) }, Math.ceil((ws.length - mine.length) / mine.length));
  }
  for (const w of bare) {
    const text = w.text.trim();
    if (CALL.test(text) || (NOTE.test(text) && /\d/.test(text))) out.notes.push({ space, on: sheetsOf(space, middleOf(w)), text, top: w.top, box: wordBox(w) });
    else if (MARK.test(text.normalize('NFKC'))) put({ shape: 'text', parts: [text], tops: [w.top], box: wordBox(w), c: middleOf(w), r: Math.max(w.w, w.h) / 2 });
  }

  // --- 꼴에서 뻗은 선 ----------------------------------------------------------------
  const shaped = made.filter((t) => t.shape !== 'text' && !t.in);
  if (shaped.length && lines) {
    const tree = boxTree(shaped.length, (i) => ((t) => ({ minX: t.c.x - 1.2 * t.r, minY: t.c.y - 1.2 * t.r, maxX: t.c.x + 1.2 * t.r, maxY: t.c.y + 1.2 * t.r }))(shaped[i]!));
    for (let k = 0; k < segs.length; k += 4)
      for (const [x, y, fx, fy] of [[segs[k]!, segs[k + 1]!, segs[k + 2]!, segs[k + 3]!], [segs[k + 2]!, segs[k + 3]!, segs[k]!, segs[k + 1]!]] as const)
        for (const i of climb(tree, (x0, y0, x1, y1) => x0 <= x && x1 >= x && y0 <= y && y1 >= y, Infinity)!) {
          const t = shaped[i]!;
          const [d, l] = [Math.hypot(x - t.c.x, y - t.c.y), Math.hypot(fx - x, fy - y)];
          if (d < 0.6 * t.r || d > 1.12 * t.r || l < 0.5 * t.r) continue;
          if (((x - t.c.x) * (fx - x) + (y - t.c.y) * (fy - y)) / (d * l) < 0.985) continue;
          t.tails.push({ a: Math.atan2(fy - y, fx - x), long: l / t.r });
        }
  }
  out.tags.push(...made);

  // --- 상세의 제목 -----------------------------------------------------------------
  const wordTree = boxTree(words.length, (i) => wordBox(words[i]!));
  const inBox = (b: Box): Word[] => climb(wordTree, (x0, y0, x1, y1) => x0 <= b.maxX && x1 >= b.minX && y0 <= b.maxY && y1 >= b.minY, Infinity)!.map((i) => words[i]!);
  for (const t of made) {
    if (t.shape === 'text' || t.in || t.parts.length > 2 || t.vague || !/^[A-Z0-9]{1,3}['’]?$/i.test(t.parts[0]!)) continue;
    const { c, r } = t;
    // 제목은 꼴의 바로 오른쪽에서 시작한다: 가리키는 기호 곁의 방 이름은 더 멀다
    const title = inBox({ minX: c.x + 0.85 * r, minY: c.y - 1.1 * r, maxX: c.x + 2.6 * r, maxY: c.y + 1.3 * r })
      .filter((w) => ((b) => Math.abs(w.dir) < 0.05 && b.minX > c.x + 0.85 * r && b.minX < c.x + 2.6 * r)(wordBox(w)) && (!t.tops.includes(w.top) || w.home === '') && (w.text.match(/\p{L}/gu)?.length ?? 0) > 1 && !MARK.test(w.text.trim().normalize('NFKC')) && !SCALED.test(w.text))
      .sort((a, b) => b.h - a.h || a.x - b.x)[0];
    if (!title) continue;
    // 제목 아래에 그은 줄이나 축척이 있어야 제목이다
    const wide = wordBox(title).maxX - c.x - r;
    const under = t.tails.some((x) => Math.abs(Math.sin(x.a)) < 0.05 && Math.cos(x.a) > 0 && x.long * r >= 0.7 * wide);
    const scale = inBox({ minX: c.x - r, minY: c.y - 2.5 * r, maxX: c.x + 1.1 * (wide + r), maxY: c.y + 0.4 * r }).some((w) => SCALED.test(w.text) && wordBox(w).minX < c.x + 3 * r);
    if (under || scale) out.heads.push({ space, on: t.on, no: t.parts[0]!, back: t.parts[1] ?? '', title: title.text.trim(), tops: [...t.tops, title.top], box: { minX: t.box.minX, minY: t.box.minY, maxX: wordBox(title).maxX, maxY: t.box.maxY } });
  }
  for (const w of words) {
    const m = w.text.length <= 60 && !tables.has(middleOf(w)) ? (HEADED.exec(w.text.trim()) ?? PAIRED.exec(w.text.trim())) : null;
    if (m && !NOTE.test(w.text.replace(m[0], '')) && !out.heads.some((h) => h.space === space && h.tops.includes(w.top))) out.heads.push({ space, on: sheetsOf(space, middleOf(w)), no: m[1]!, back: '', title: w.text.trim(), tops: [w.top], box: wordBox(w) });
  }
}

// --- 표 읽기 --------------------------------------------------------------------------

type Read = Omit<TableFact, 'space' | 'on'> & { turn: number; rect: Rect };

/** 머리글이 있는 표들. has = 그 점이 찾은 표 안인지 */
function tablesIn(words: readonly Word[], segs: Float64Array): { list: Read[]; has: (p: Vec2) => boolean } {
  const list: Read[] = [];
  const planes: Plane[] = [];
  const near = 0.6;
  const heads = words.filter((w) => w.text.length <= 40 && headRole(w.text, true));
  const turns: number[] = [];
  for (const w of heads) if (!turns.some((t) => Math.abs(t - w.dir) < 0.003)) turns.push(w.dir);
  for (const turn of turns) {
    const plane = new Plane(words, segs, turn);
    const done: Rect[] = [];
    const textOf = (c: Rect): { text: string; seats: Plane['sets'] } => {
      const seats = plane.within(c).filter((s) => s.q === 0).map((s) => ({ s, m: ((p) => plane.to(p.x, p.y))(middleOf(s.w)) }));
      seats.sort((a, b) => (Math.abs(a.m.y - b.m.y) > 0.5 * Math.min(a.s.w.h, b.s.w.h) ? b.m.y - a.m.y : a.m.x - b.m.x));
      return { text: seats.map(({ s }) => s.w.text.trim()).join(' '), seats: seats.map(({ s }) => s) };
    };
    const above = (rect: Rect, h: number): string => plane.within([rect[0] - h, rect[3], rect[2] + h, rect[3] + 6 * h]).filter((s) => s.q === 0).sort((a, b) => b.w.h - a.w.h || a.y - b.y)[0]?.w.text.trim() ?? '';
    /** 선이 없는 표 */
    const open = (seat: Plane['sets'][number]): void => {
      const t = openTable(plane, seat);
      if (!t) return;
      const cell = (seats: Plane['sets']): CellFact | null => {
        if (!seats.length) return null;
        const box = seats.map((s) => wordBox(s.w)).reduce((m, b) => ({ minX: Math.min(m.minX, b.minX), minY: Math.min(m.minY, b.minY), maxX: Math.max(m.maxX, b.maxX), maxY: Math.max(m.maxY, b.maxY) }));
        const text = seats.reduce((out, s, i) => (i ? `${out}${Math.abs(seats[i - 1]!.y - s.y) > 0.75 * s.w.h ? '\n' : ' '}` : '') + s.w.text.trim(), '');
        return { text, ...(seats.length === 1 && !seats[0]!.w.text.includes('\n') ? { at: seats[0]!.w.at } : {}), box };
      };
      done.push(t.rect);
      planes.push(plane);
      list.push({ name: above(t.rect, seat.w.h), heads: t.heads, rows: t.rows.map((r) => r.map(cell)), box: plane.world(t.rect), tops: [...new Set(t.rows.flat(2).map((s) => s.w.top))], turn, rect: t.rect });
    };
    const keyRole = (r: HeadRole | null): boolean => r === 'mark' || r === 'number' || r === 'no';
    for (const seat of plane.sets) {
      if (seat.q !== 0 || !heads.includes(seat.w)) continue;
      // 조금(0.2° ~ 2°) 돌려 놓은 평면이 함께 있으면 곧은 표가 그 방향에서도 반쯤 읽힌다(825차): 제 방향에서만 읽는다
      if (turns.some((t) => Math.abs(t - seat.w.dir) < Math.abs(turn - seat.w.dir) - 1e-9)) continue;
      const { h } = seat.w;
      if (done.some((r) => seat.x > r[0] && seat.x < r[2] && seat.y > r[1] && seat.y < r[3])) continue;
      const at = plane.cellAt(seat.x, seat.y, h);
      // 글 하나를 두른 칸이 없으면 선이 없는 표일 수 있다(810차)
      if (!at || textOf(at).seats.some((o) => o !== seat && Math.abs(o.y - seat.y) < 0.75 * h && headRole(o.w.text))) {
        if (keyRole(headRole(seat.w.text))) open(seat);
        continue;
      }
      if (!keyRole(headRole(textOf(at).text))) continue;
      const step = (c: Rect, dir: number): Rect | null => plane.beside(c, dir, h);
      /** 머리글의 칸들: 가로(axis 0)나 세로(axis 1)로 이어진 것 */
      const along = (axis: 0 | 1): Rect[] => {
        const own = [at];
        const level = (c: Rect): boolean => Math.abs(c[1 - axis]! - at[1 - axis]!) <= near * h && Math.abs(c[3 - axis]! - at[3 - axis]!) <= near * h;
        for (const dir of axis ? [1, 3] : [0, 2]) for (let c = step(at, dir); c && level(c); c = step(c, dir)) dir === 0 || dir === 3 ? own.push(c) : own.unshift(c);
        return own;
      };
      const told = (l: readonly Rect[]): number => l.filter((c) => headRole(textOf(c).text)).length;
      const [flat, tall] = [along(0), along(1)];
      const axis = told(tall) > told(flat) ? 1 : 0;
      const line = axis ? tall : flat;
      // 옆으로 나눠 이어 적은 표: 같은 머리글이 되풀이되면 그 가운데 하나만큼이다
      const same = line.flatMap((c, i) => (textOf(c).text === textOf(at).text ? [i] : []));
      const span = same.length > 1 ? same[1]! - same[0]! : 0;
      const from = span ? line.indexOf(at) - (same[0]! % span) : 0;
      const cells = span ? line.slice(Math.max(0, from), from + span) : line;
      if (told(cells) < 2) continue;
      const key = cells.indexOf(at);
      /** 두 층으로 적은 머리글: 아래(오른쪽) 층의 칸들로 바꾼다 */
      const split = cells.flatMap((c, i): { box: Rect; text: string }[] => {
        const text = textOf(c).text;
        if (axis || i === key) return [{ box: c, text }];
        const low = plane.cellAt((c[0] + c[2]) / 2 + 0.01 * h, c[1] - 0.3 * h, h) ?? plane.cellAt(c[0] + 0.5 * h, c[1] - 0.3 * h, h);
        if (!low || low[2] - low[0] > 0.8 * (c[2] - c[0])) return [{ box: c, text }];
        const out: Rect[] = [];
        for (let x = c[0] + 0.3 * h; x < c[2] - 0.3 * h; ) {
          const q = plane.cellAt(x, c[1] - 0.3 * h, h);
          if (!q || q[2] <= x) break;
          out.push(q);
          x = q[2] + 0.3 * h;
        }
        return out.length > 1 ? out.map((q) => ({ box: q, text: `${text}\n${textOf(q).text}` })) : [{ box: c, text }];
      });
      const deep = split.some((s) => s.text.includes('\n') && !cells.some((c) => c === s.box));
      const rows: Rect[] = [];
      /** 부호의 칸을 하나씩 따라간다 */
      const go = (dir: number): Rect[] => {
        const got: Rect[] = [];
        for (let c = step(at, dir); c; c = step(c, dir)) {
          if (Math.abs(c[axis]! - at[axis]!) > near * h || Math.abs(c[axis + 2]! - at[axis + 2]!) > near * h) break;
          got.push(c);
        }
        return got;
      };
      rows.push(...go(axis ? 0 : 3));
      if (!rows.length && !axis) rows.push(...go(1));
      if (!rows.length) continue;
      const boxed = (r: Rect): Box => plane.world(r);
      /** 줄 하나에서 그 열의 칸. 줄 안에 칸이 여럿이면(부호만 합친 것) 모두 이어 읽는다 */
      const pick = (row: Rect, col: Rect): CellFact | null => {
        const x = (col[axis]! + col[axis + 2]!) / 2;
        const got: Rect[] = [];
        const [from, to] = [row[1 - axis]!, row[3 - axis]!];
        for (let y = to - 0.25 * h; y > from; ) {
          const c = axis ? plane.cellAt(y, x, h) : plane.cellAt(x, y, h);
          if (!c) return null;
          got.push(c);
          y = c[1 - axis]! - 0.25 * h;
        }
        if (!got.length) return null;
        const own = got.map(textOf);
        const seats = own.flatMap((o) => o.seats);
        const wide = got.some((c) => c[1 - axis]! < from - near * h || c[3 - axis]! > to + near * h);
        const texts = own.map((o) => o.text).filter(Boolean);
        return { text: texts.join('\n'), ...(seats.length === 1 && !seats[0]!.w.text.includes('\n') ? { at: seats[0]!.w.at } : {}), box: boxed(got.reduce((m, c) => [Math.min(m[0], c[0]), Math.min(m[1], c[1]), Math.max(m[2], c[2]), Math.max(m[3], c[3])])), ...(wide ? { wide: true } : {}) };
      };
      const all = [...cells, ...rows, ...split.map((s) => s.box)];
      const rect = all.reduce<Rect>((m, c) => [Math.min(m[0], c[0]), Math.min(m[1], c[1]), Math.max(m[2], c[2]), Math.max(m[3], c[3])], [Infinity, Infinity, -Infinity, -Infinity]);
      // 두 층 머리글의 아래 층은 줄이 아니다
      const body = deep ? rows.filter((r) => !split.some((s) => s.box[1] < at[1] - near * h && Math.abs((r[1] + r[3]) / 2 - (s.box[1] + s.box[3]) / 2) < near * h)) : rows;
      done.push(rect);
      planes.push(plane);
      const tops = [...new Set(plane.within(rect).map((s) => s.w.top))];
      // 제목: 바로 위에 적은 가장 큰 글
      list.push({ name: above(rect, h), heads: split.map((s) => ({ text: s.text.replace(/\n/g, ' '), role: headRole(s.text) })), rows: body.map((r) => split.map((s) => (s.box === at ? pick(r, at) : pick(r, s.box)))), box: boxed(rect), tops, turn, rect });
    }
  }
  return {
    list,
    has: (p) =>
      list.some((t, i) => {
        const { x, y } = planes[i]!.to(p.x, p.y);
        return x > t.rect[0] && x < t.rect[2] && y > t.rect[1] && y < t.rect[3];
      }),
  };
}
