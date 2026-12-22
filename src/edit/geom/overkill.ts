/**
 * OVERKILL: 중복되거나 겹치는 객체 정리.
 * 1. 중복: 종류·(무시하지 않은) 특성·형상이 공차 안에서 같은 객체. 선·폴리선·스플라인은 방향이 반대여도, 타원은 장축을 반대로 적었어도
 *    같다. 먼저 고른 것이 남는다.
 * 2. 같은 직선 위의 선: 다른 선(또는 폴리선의 직선 세그먼트)에 덮인 선은 지우고, 부분 겹침·끝과 끝은 옵션에 따라
 *    먼저 고른 선을 늘리고 나머지를 지운다. 공차 안에서 살짝 돌아간 선은 덮인 것과 부분 겹침만 본다.
 * 3. 같은 원 위의 호: 원이나 다른 호(폴리선의 호 세그먼트)에 덮인 호는 지우고, 겹치거나 닿는 호는 합친다(한 바퀴면 원).
 * 4. 폴리선 최적화: 길이 0 세그먼트, 같은 방향으로 이어지는 일직선 정점, 한 호로 합쳐지는 연속 호 정점을 지운다
 *    (정점마다 폭이 다른 폴리선은 건드리지 않는다).
 */
import type { ArcEntity, CircleEntity, EllipseEntity, Entity, LineEntity, LwPolylineEntity } from '../../core/model';
import { maxOf, minOf } from '../../core/arrays';
import { tableKey } from '../../core/model';
import { lwVertices, packLw } from '../../core/lwpoly';
import type { ArcPiece } from './curve';
import { TAU, bulgeToSweep, ccwFrom, cross, dist, dot, normAngle, sub, sweepToBulge } from './math';
import { bulgePieces, cloneEntity, entityPath, inherit, lwVerts } from './path';
import { planProj, planZ } from './ocs';
import { reverseEntity, reverseSpline } from './query';
import type { EditResult } from './types';

export type OverkillProp = 'color' | 'layer' | 'linetype' | 'ltscale' | 'lineweight' | 'transparency' | 'plotstyle' | 'thickness' | 'material';

export interface OverkillOptions {
  /** 비교 공차(기본 0.000001) */
  tolerance?: number;
  /** 비교하지 않을 특성 */
  ignore?: Iterable<OverkillProp>;
  /** 폴리선 안의 세그먼트 최적화(기본 참) */
  optimizePolylines?: boolean;
  /** 부분 겹침 결합(기본 참) */
  combineOverlap?: boolean;
  /** 끝과 끝 결합(기본 참) */
  combineEndToEnd?: boolean;
  /** 폴리선 세그먼트 폭 무시: 폭 있는 폴리선도 덮기·최적화에 쓴다(기본 거짓) */
  ignoreWidths?: boolean;
  /** 폴리선 분할 안 함: 폴리선은 바꾸지 않는다(최적화하지 않는다, 기본 거짓) */
  noBreakPolylines?: boolean;
  /** 연관 객체 유지: 반응자가 있는 객체(연관 치수·해치·배열의 형상)는 지우거나 바꾸지 않는다(기본 거짓) */
  keepAssociative?: boolean;
}

/** 연관 객체(반응자가 붙은 형상) */
function isAssociative(e: Entity): boolean {
  return !!e.reactors?.length;
}

export interface OverkillResult {
  result: EditResult;
  duplicates: number;
  overlaps: number;
}

// ---------------------------------------------------------------------------
// 특성·형상 비교
// ---------------------------------------------------------------------------

function propKey(e: Entity, ignore: Set<OverkillProp>): string {
  const k: (string | number)[] = [];
  if (!ignore.has('layer')) k.push(tableKey(e.layer));
  if (!ignore.has('color')) k.push(`${e.color.aci}:${e.color.rgb ?? ''}:${e.color.name ?? ''}`);
  if (!ignore.has('linetype')) k.push(tableKey(e.linetype || 'BYLAYER'));
  if (!ignore.has('ltscale')) k.push(+e.ltscale.toFixed(9));
  if (!ignore.has('lineweight')) k.push(e.lineweight);
  if (!ignore.has('transparency')) k.push(e.transparency);
  if (!ignore.has('plotstyle')) k.push(e.plotStyle ?? '');
  if (!ignore.has('thickness')) k.push(e.thickness ?? 0);
  if (!ignore.has('material')) k.push(e.material ?? '');
  k.push(e.paperSpace ? 1 : 0, e.invisible ? 1 : 0);
  return JSON.stringify(k);
}

/** 어디서나 비교하지 않는 식별 정보(블록 속성의 핸들 포함) */
const ID_KEYS = new Set(['handle', 'owner', 'xdict', 'reactors', 'dwgRaw']);
/** 객체 자신의 특성(따로 propKey로 비교) */
const SKIP = new Set(['layer', 'color', 'linetype', 'lineweight', 'ltscale', 'transparency', 'plotStyle', 'thickness', 'material', 'hyperlink', 'xdata', 'paperSpace', 'invisible']);

type Tok = string | number;

function flatten(v: unknown, out: Tok[], top: boolean): void {
  if (v === undefined || v === null) {
    out.push('~');
    return;
  }
  if (typeof v === 'number') {
    out.push(v);
    return;
  }
  if (typeof v === 'string' || typeof v === 'boolean') {
    out.push(`s${String(v)}`);
    return;
  }
  if (v instanceof Uint8Array) {
    out.push(`b${v.length}`);
    return;
  }
  // 평탄 좌표(Float64Array)는 수 배열과 같게
  if (Array.isArray(v) || v instanceof Float64Array) {
    out.push(`[${v.length}`);
    for (const x of v) flatten(x, out, false);
    return;
  }
  if (typeof v === 'object') {
    const keys = Object.keys(v as object)
      .filter((k) => !ID_KEYS.has(k) && !(top && SKIP.has(k)) && (v as Record<string, unknown>)[k] !== undefined)
      .sort();
    out.push(`{${keys.join(',')}`);
    for (const k of keys) flatten((v as Record<string, unknown>)[k], out, false);
  }
}

function tokens(e: Entity): Tok[] {
  const out: Tok[] = [];
  flatten(e, out, true);
  return out;
}

/** 방향을 따지지 않는 정규형(선·폴리선은 두 방향 가운데 작은 쪽) */
function canonical(e: Entity, tol: number): Tok[] {
  if (e.type === 'LINE') {
    const a = e.start;
    const b = e.end;
    const swap = a.x > b.x || (a.x === b.x && (a.y > b.y || (a.y === b.y && a.z > b.z)));
    return tokens(swap ? { ...e, start: b, end: a } : e);
  }
  if (e.type === 'LWPOLYLINE' || (e.type === 'POLYLINE' && (e.kind === '2d' || e.kind === '3d'))) {
    const f = tokens(e);
    const r = reverseEntity(e).replace?.[0];
    if (!r) return f;
    const t = tokens(r);
    return lexLess(t, f) ? t : f;
  }
  if (e.type === 'SPLINE' && !e.helix) {
    const f = tokens(e);
    const t = tokens(reverseSpline(e));
    return lexLess(t, f, tol) ? t : f;
  }
  if (e.type === 'ELLIPSE') return ellipseTokens(e);
  return tokens(e);
}

/**
 * 타원의 정규형(756차): 같은 곡선도 장축을 반대로 적으면 매개변수가 π만큼, 법선을 반대로 적으면(거울상) 매개변수의 부호가 다르다 —
 * 정한 쪽(흔한 각도에 걸리지 않는 방향)의 장축·법선으로 모은다. 호의 두 끝은 cos·sin으로 적어 0과 2π가 갈리지 않게 한다
 */
function ellipseTokens(e: EllipseEntity): Tok[] {
  const N = e.extrusion ?? { x: 0, y: 0, z: 1 };
  let a = e.majorAxis;
  let u0 = e.startParam;
  let u1 = e.endParam;
  const full = Math.abs(Math.abs(u1 - u0) - TAU) < 1e-9 || Math.abs(u1 - u0) < 1e-12;
  const down = N.x * 0.13 + N.y * 0.29 + N.z < 0;
  if (down) [u0, u1] = [-u1, -u0];
  if (a.x * 0.955 + a.y * 0.2955 + a.z * 0.13 < 0) {
    a = { x: -a.x, y: -a.y, z: -a.z };
    u0 += Math.PI;
    u1 += Math.PI;
  }
  const n = down ? { x: -N.x, y: -N.y, z: -N.z } : N;
  const out = tokens({ ...e, majorAxis: a, extrusion: undefined, startParam: 0, endParam: 0 });
  out.push(n.x, n.y, n.z, full ? 'sfull' : 'sarc');
  if (!full) out.push(Math.cos(u0), Math.sin(u0), Math.cos(u1), Math.sin(u1));
  return out;
}

function lexLess(a: Tok[], b: Tok[], tol = 0): boolean {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const x = a[i]!;
    const y = b[i]!;
    if (x === y) continue;
    if (tol > 0 && typeof x === 'number' && typeof y === 'number' && Math.abs(x - y) <= tol) continue;
    if (typeof x === 'number' && typeof y === 'number') return x < y;
    return String(x) < String(y);
  }
  return a.length < b.length;
}

function sameTokens(a: Tok[], b: Tok[], tol: number): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!;
    const y = b[i]!;
    if (typeof x === 'number' && typeof y === 'number') {
      if (!(Math.abs(x - y) <= tol)) return false;
    } else if (x !== y) return false;
  }
  return true;
}

/** 이만큼 큰 묶음은 후보 표로 짝을 찾는다(작으면 첫 수 창을 그냥 훑는다) */
const NEAR_MIN = 32;
/** 후보 자리를 고를 때 값이 몇 가지인지 세어 볼 객체 수 */
const NEAR_SAMPLE = 64;

/**
 * 중복 후보 찾기(99차). 같음(sameTokens)은 모든 수 자리가 공차 안이어야 하므로 한 자리 D에서도 공차 안이다. 묶음 객체를 D 값 차례로 줄 세워 두고,
 * 객체 i와 D 값이 공차(조금 넉넉히) 안이면서 묶음 차례로 i 뒤인 객체를 차례대로 돌려준다 — 같은 객체를 빠짐없이 담고, 같지 않은 것은 sameTokens가 거른다.
 * 같은 쌍을 같은 차례로 견주므로 결과는 첫 수 창으로 훑을 때와 같다(첫 수 창에 든 쌍만 같을 수 있다: 첫 수도 공차 안이어야 하고 첫 수 차례로 줄 섰다).
 * 전에는 첫 수가 모두 같은 묶음(폴리선의 첫 볼록도 0 등)이면 묶음 전체가 창이라 쌍을 모두 견주었다(객체 7,483개 도면 하나에 약 2천만 쌍, -OVERKILL 약 1.6초).
 * D는 표본 객체에서 값이 가장 여러 가지인 수 자리(모든 객체가 그 자리에 수를 가져야 한다). 그런 자리가 없거나 첫 수가 NaN이면
 * (묶음 차례가 정해지지 않아 첫 수 창이 중간에 끊긴다) null — 전처럼 훑는다
 */
function nearIndex(b: readonly { tok: Tok[]; first: number }[], tol: number): ((i: number) => number[]) | null {
  const n = b.length;
  if (n < NEAR_MIN || b.some((x) => Number.isNaN(x.first))) return null;
  const len = b[0]!.tok.length;
  const sample = Array.from({ length: Math.min(n, NEAR_SAMPLE) }, (_, t) => b[Math.floor((t * n) / Math.min(n, NEAR_SAMPLE))]!.tok);
  let d = -1;
  let most = 1;
  const seen = new Set<number>();
  for (let k = 0; k < len && most < sample.length; k++) {
    seen.clear();
    let num = true;
    for (const t of sample) {
      const v = t[k];
      if (typeof v !== 'number') {
        num = false;
        break;
      }
      seen.add(v);
    }
    if (num && seen.size > most) {
      d = k;
      most = seen.size;
    }
  }
  if (d < 0 || b.some((x) => typeof x.tok[d] !== 'number')) return null;
  const val = Float64Array.from(b, (x) => x.tok[d] as number);
  // 무한·NaN은 그 자리가 공차 안일 수 없어 아무와도 같지 않다
  const ord = [...val.keys()].filter((i) => Number.isFinite(val[i]!)).sort((p, q) => val[p]! - val[q]! || p - q);
  const sorted = Float64Array.from(ord, (i) => val[i]!);
  return (i) => {
    const v = val[i]!;
    if (!Number.isFinite(v)) return [];
    // 넉넉히: 빼기의 반올림이 공차 안 객체를 빼지 않게
    const m = 2 * tol + Math.abs(v) * 1e-12;
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sorted[mid]! < v - m) lo = mid + 1;
      else hi = mid;
    }
    const out: number[] = [];
    for (let p = lo; p < sorted.length && sorted[p]! <= v + m; p++) if (ord[p]! > i) out.push(ord[p]!);
    return out.sort((x, y) => x - y);
  };
}

// ---------------------------------------------------------------------------

interface Item {
  e: Entity;
  /** 선택 순서 */
  rank: number;
  pk: string;
}

export function overkill(list: readonly Entity[], opt: OverkillOptions = {}): OverkillResult {
  const tol = Math.max(0, opt.tolerance ?? 1e-6) + 1e-12;
  const ignore = new Set(opt.ignore ?? []);
  const combineOverlap = opt.combineOverlap ?? true;
  const combineEnd = opt.combineEndToEnd ?? true;
  const keep = opt.keepAssociative ? isAssociative : () => false;
  const wide = !!opt.ignoreWidths;
  const removed = new Set<string>();
  const replaced = new Map<string, Entity>();
  const added: Entity[] = [];
  let duplicates = 0;
  let overlaps = 0;
  const items: Item[] = list.map((e, rank) => ({ e, rank, pk: propKey(e, ignore) }));

  // 1. 중복
  {
    const buckets = new Map<string, { it: Item; tok: Tok[]; first: number }[]>();
    for (const it of items) {
      const tok = canonical(it.e, tol);
      const sig = it.e.type + '|' + it.pk + '|' + tok.length + '|' + tok.filter((t) => typeof t === 'string').join('|');
      const first = (tok.find((t) => typeof t === 'number') as number | undefined) ?? 0;
      let b = buckets.get(sig);
      if (!b) buckets.set(sig, (b = []));
      b.push({ it, tok, first });
    }
    for (const b of buckets.values()) {
      if (b.length < 2) continue;
      b.sort((p, q) => p.first - q.first || p.it.rank - q.it.rank);
      const gone = new Set<number>();
      /** i와 j를 견준다. i가 지워지면 참 */
      const visit = (i: number, j: number): boolean => {
        if (gone.has(j)) return false;
        if (!sameTokens(b[i]!.tok, b[j]!.tok, tol)) return false;
        // 먼저 고른 것이 남는다(연관 객체 유지면 연관 객체를 남긴다, 둘 다 연관이면 둘 다)
        const ki = keep(b[i]!.it.e);
        const kj = keep(b[j]!.it.e);
        if (ki && kj) return false;
        const drop = ki ? j : kj ? i : b[i]!.it.rank <= b[j]!.it.rank ? j : i;
        gone.add(drop);
        removed.add(b[drop]!.it.e.handle);
        duplicates++;
        return drop === i;
      };
      const near = nearIndex(b, tol);
      for (let i = 0; i < b.length; i++) {
        if (gone.has(i)) continue;
        if (near) {
          for (const j of near(i)) if (visit(i, j)) break;
        } else for (let j = i + 1; j < b.length && b[j]!.first - b[i]!.first <= tol; j++) if (visit(i, j)) break;
      }
    }
  }
  const alive = items.filter((it) => !removed.has(it.e.handle));

  // 2. 같은 직선 위의 선
  overlaps += lineOverlaps(alive, tol, combineOverlap, combineEnd, removed, replaced, keep, wide);
  // 3. 같은 원 위의 호
  overlaps += arcOverlaps(
    alive.filter((it) => !removed.has(it.e.handle)),
    tol,
    combineOverlap,
    combineEnd,
    removed,
    replaced,
    added,
    keep,
    wide,
  );
  // 4. 폴리선 최적화(폴리선 분할 안 함이면 건너뛴다)
  if ((opt.optimizePolylines ?? true) && !opt.noBreakPolylines) {
    for (const it of alive) {
      if (removed.has(it.e.handle) || it.e.type !== 'LWPOLYLINE' || keep(it.e)) continue;
      const r = optimizeLw(it.e, tol, wide);
      if (r) {
        replaced.set(it.e.handle, r.e);
        overlaps += r.removed;
      }
    }
  }
  const result: EditResult = {};
  const rep = [...replaced.values()].filter((e) => !removed.has(e.handle));
  if (rep.length) result.replace = rep;
  if (removed.size) result.remove = [...removed];
  if (added.length) result.add = added;
  result.message = `${duplicates}개의 중복 항목 삭제됨\n${overlaps}개의 겹치는 객체 또는 세그먼트 삭제됨`;
  return { result, duplicates, overlaps };
}

// ---------------------------------------------------------------------------
// 선
// ---------------------------------------------------------------------------

interface Seg {
  it: Item | null;
  /** 폴리선 세그먼트(덮기만 하고 바뀌지 않는다) */
  fixed: boolean;
  a: { x: number; y: number };
  b: { x: number; y: number };
  z: number;
  pk: string;
  rank: number;
  th: number;
  c: number;
}

function segOf(a: { x: number; y: number }, b: { x: number; y: number }): { th: number; c: number } | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l = Math.hypot(dx, dy);
  if (!(l > 0)) return null;
  let ux = dx / l;
  let uy = dy / l;
  let th = Math.atan2(uy, ux);
  if (th < 0) th += Math.PI;
  if (th >= Math.PI - 1e-12) th -= Math.PI;
  if (Math.abs(Math.atan2(uy, ux) - th) > 1e-9) {
    ux = -ux;
    uy = -uy;
  }
  return { th, c: ux * a.y - uy * a.x };
}

function lineOverlaps(
  items: Item[],
  tol: number,
  combineOverlap: boolean,
  combineEnd: boolean,
  removed: Set<string>,
  replaced: Map<string, Entity>,
  keep: (e: Entity) => boolean = () => false,
  wide = false,
): number {
  const segs: Seg[] = [];
  for (const it of items) {
    const e = it.e;
    if (e.type === 'LINE') {
      if (Math.abs(e.start.z - e.end.z) > tol) continue;
      const s = segOf(e.start, e.end);
      // 연관 객체 유지: 덮기만 하고 바뀌지 않는다
      const fixed = keep(e);
      if (s) segs.push({ it: fixed ? null : it, fixed, a: e.start, b: e.end, z: e.start.z, pk: it.pk, rank: it.rank, ...s });
    } else if (e.type === 'LWPOLYLINE' || (e.type === 'POLYLINE' && e.kind === '2d')) {
      const path = entityPath(e);
      if (!path) continue;
      if (!wide && path.pieces.some((p) => (p.w0 ?? 0) > 0 || (p.w1 ?? 0) > 0)) continue;
      for (const p of path.pieces) {
        if (p.k !== 'line') continue;
        const s = segOf(p.a, p.b);
        if (s) segs.push({ it: null, fixed: true, a: p.a, b: p.b, z: path.z, pk: it.pk, rank: it.rank, ...s });
      }
    }
  }
  if (segs.length < 2) return 0;
  // 방향 → 직선 거리로 묶는다
  const byKey = new Map<string, Seg[]>();
  for (const s of segs) {
    const k = s.pk + '|' + Math.round(s.z / Math.max(tol, 1e-12));
    let g = byKey.get(k);
    if (!g) byKey.set(k, (g = []));
    g.push(s);
  }
  let count = 0;
  for (const g of byKey.values()) {
    if (g.length < 2) continue;
    g.sort((p, q) => p.th - q.th);
    let i = 0;
    while (i < g.length) {
      let j = i + 1;
      while (j < g.length && g[j]!.th - g[j - 1]!.th <= 1e-7) j++;
      const band = g.slice(i, j);
      i = j;
      if (band.length < 2) continue;
      band.sort((p, q) => p.c - q.c);
      let k = 0;
      while (k < band.length) {
        let m = k + 1;
        while (m < band.length && band[m]!.c - band[m - 1]!.c <= tol) m++;
        const line = band.slice(k, m);
        k = m;
        if (line.length >= 2 && line.some((s) => !s.fixed)) count += collinear(line, tol, combineOverlap, combineEnd, removed, replaced);
      }
    }
    count += tiltedOverlaps(g, tol, combineOverlap, removed, replaced);
  }
  return count;
}

/**
 * 공차 안에서 살짝 돌아간 선(756차): 짧은 쪽의 두 끝이 긴 쪽의 직선에서 공차 안이고 서로 겹치면 같은 직선 위의 선으로 본다. 위의 묶음은 방향이
 * 1e-7라디안 안이고 원점에서 잰 직선 거리가 공차 안인 것만 모아, 공차를 키워도 조금 돌아간 선은 지워지지 않았다.
 * 끝과 끝만 닿은 것은 잇지 않는다(결정 — 잘게 나눈 곡선이 펴진다). 공차의 두 배보다 짧은 선은 방향을 알 수 없어 보지 않는다.
 * g는 방향(th, 0~π) 차례로 줄 선 같은 특성·높이의 선이다
 */
function tiltedOverlaps(g: Seg[], tol: number, combineOverlap: boolean, removed: Set<string>, replaced: Map<string, Entity>): number {
  const n = g.length;
  if (g.every((s) => s.fixed)) return 0;
  const lens = g.map((s) => dist(s.a, s.b));
  /** 방향이 v 이상인 첫 자리 */
  const at = (v: number) => {
    let lo = 0;
    let hi = n;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (g[mid]!.th < v) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  // 방향이 똑같지는 않으면서 공차만큼 돌아간 폭 안인 짝이 있는 선만 고른다 — 흔한 도면은 여기서 끝난다. mark는 짝이 될 수 있는 구간의 차분
  const shorts: number[] = [];
  const mark = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) {
    const s = g[i]!;
    if (!(lens[i]! > 2 * tol) || (s.it && removed.has(s.it.e.handle))) continue;
    const w = Math.asin((2 * tol) / lens[i]!) + 1e-12;
    // 수평 바로 위와 바로 아래는 이어져 있다(0 = π)
    const spans: [number, number][] = [[at(s.th - w), at(s.th + w)]];
    if (s.th - w < 0) spans.push([at(s.th - w + Math.PI), n]);
    if (s.th + w >= Math.PI) spans.push([0, at(s.th + w - Math.PI)]);
    const same = at(s.th + 1e-13) - at(s.th - 1e-13);
    if (spans.reduce((c, [p, q]) => c + Math.max(0, q - p), 0) <= same) continue;
    shorts.push(i);
    for (const [p, q] of spans)
      if (q > p) {
        mark[p]!++;
        mark[q]!--;
      }
  }
  if (!shorts.length) return 0;
  const pool: number[] = [];
  for (let i = 0, c = 0; i < n; i++) if ((c += mark[i]!) > 0) pool.push(i);
  const find = segBoxes(pool.map((i) => g[i]!), tol);
  /** 긴 선 → 그 직선 위의 짧은 선들 */
  const on = new Map<number, Set<number>>();
  for (const i of shorts) {
    const x = g[i]!;
    const seen = new Set<number>();
    for (const p of [x.a, x.b])
      for (const q of find(p)) {
        const j = pool[q]!;
        const y = g[j]!;
        if (j === i || seen.has(j) || lens[j]! < lens[i]! || (x.fixed && y.fixed)) continue;
        seen.add(j);
        const d = { x: (y.b.x - y.a.x) / lens[j]!, y: (y.b.y - y.a.y) / lens[j]! };
        if (Math.abs(cross(d, sub(x.a, y.a))) > tol || Math.abs(cross(d, sub(x.b, y.a))) > tol) continue;
        const t0 = dot(sub(x.a, y.a), d);
        const t1 = dot(sub(x.b, y.a), d);
        if (Math.min(lens[j]!, Math.max(t0, t1)) - Math.max(0, Math.min(t0, t1)) <= tol) continue;
        let set = on.get(j);
        if (!set) on.set(j, (set = new Set()));
        set.add(i);
      }
  }
  let count = 0;
  // 앞에서 늘린 선은 자리가 달라졌으니 더 견주지 않는다
  const live = (s: Seg) => s.fixed || !(removed.has(s.it!.e.handle) || replaced.has(s.it!.e.handle));
  for (const j of [...on.keys()].sort((p, q) => lens[q]! - lens[p]! || g[p]!.rank - g[q]!.rank)) {
    if (!live(g[j]!)) continue;
    const group = [g[j]!, ...[...on.get(j)!].map((i) => g[i]!).filter(live)];
    if (group.length < 2) continue;
    count += collinear(group, tol, combineOverlap, false, removed, replaced);
  }
  return count;
}

/** 점에서 공차 안에 걸치는 선의 번호를 찾는 상자 나무(위에서부터 긴 쪽으로 반씩 나눈다) */
function segBoxes(segs: readonly Seg[], tol: number): (p: { x: number; y: number }) => number[] {
  type Node = { x0: number; y0: number; x1: number; y1: number; ids?: number[]; l?: Node; r?: Node };
  const build = (ids: number[]): Node => {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const i of ids) {
      const { a, b } = segs[i]!;
      x0 = Math.min(x0, a.x, b.x);
      y0 = Math.min(y0, a.y, b.y);
      x1 = Math.max(x1, a.x, b.x);
      y1 = Math.max(y1, a.y, b.y);
    }
    if (ids.length <= 8) return { x0, y0, x1, y1, ids };
    const key = x1 - x0 > y1 - y0 ? (i: number) => segs[i]!.a.x + segs[i]!.b.x : (i: number) => segs[i]!.a.y + segs[i]!.b.y;
    ids.sort((p, q) => key(p) - key(q));
    const h = ids.length >> 1;
    return { x0, y0, x1, y1, l: build(ids.slice(0, h)), r: build(ids.slice(h)) };
  };
  const root = build(segs.map((_, i) => i));
  return (p) => {
    const out: number[] = [];
    const stack = [root];
    for (let b = stack.pop(); b; b = stack.pop()) {
      if (p.x < b.x0 - tol || p.x > b.x1 + tol || p.y < b.y0 - tol || p.y > b.y1 + tol) continue;
      if (b.ids) out.push(...b.ids);
      else stack.push(b.l!, b.r!);
    }
    return out;
  };
}

function collinear(group: Seg[], tol: number, combineOverlap: boolean, combineEnd: boolean, removed: Set<string>, replaced: Map<string, Entity>): number {
  // 기준 직선: 가장 긴 것
  const ref = group.reduce((p, q) => (dist(q.a, q.b) > dist(p.a, p.b) ? q : p));
  const o = ref.a;
  const L = dist(ref.a, ref.b);
  const d = { x: (ref.b.x - ref.a.x) / L, y: (ref.b.y - ref.a.y) / L };
  const on = group.filter((s) => Math.abs(cross(d, sub(s.a, o))) <= tol && Math.abs(cross(d, sub(s.b, o))) <= tol);
  const iv = on.map((s) => {
    const t0 = dot(sub(s.a, o), d);
    const t1 = dot(sub(s.b, o), d);
    return { s, lo: Math.min(t0, t1), hi: Math.max(t0, t1) };
  });
  let count = 0;
  // 덮인 선 지우기
  const gone = new Set<typeof iv[number]>();
  for (const x of iv) {
    if (x.s.fixed) continue;
    for (const y of iv) {
      if (x === y || gone.has(y)) continue;
      if (y.lo <= x.lo + tol && y.hi >= x.hi - tol) {
        // 같은 구간이면 먼저 고른 쪽(또는 폴리선)이 남는다
        const same = Math.abs(y.lo - x.lo) <= tol && Math.abs(y.hi - x.hi) <= tol;
        if (same && !y.s.fixed && y.s.rank > x.s.rank) continue;
        gone.add(x);
        break;
      }
    }
  }
  for (const x of gone) {
    removed.add(x.s.it!.e.handle);
    count++;
  }
  if (!combineOverlap && !combineEnd) return count;
  // 겹치거나 닿는 선 합치기(폴리선 세그먼트는 합치지 않는다)
  const rest = iv.filter((x) => !gone.has(x) && !x.s.fixed).sort((p, q) => p.lo - q.lo);
  let cluster: typeof rest = [];
  let hi = -Infinity;
  const flush = () => {
    if (cluster.length > 1) {
      const keep = cluster.reduce((p, q) => (q.s.rank < p.s.rank ? q : p));
      const lo = minOf(cluster.map((c) => c.lo));
      const h = maxOf(cluster.map((c) => c.hi));
      const e = keep.s.it!.e as LineEntity;
      const t0 = dot(sub(e.start, o), d);
      const forward = t0 <= dot(sub(e.end, o), d);
      const pa = { x: o.x + d.x * lo, y: o.y + d.y * lo };
      const pb = { x: o.x + d.x * h, y: o.y + d.y * h };
      const ne = cloneEntity(e);
      ne.start = { x: (forward ? pa : pb).x, y: (forward ? pa : pb).y, z: e.start.z };
      ne.end = { x: (forward ? pb : pa).x, y: (forward ? pb : pa).y, z: e.end.z };
      replaced.set(e.handle, ne);
      for (const c of cluster)
        if (c !== keep) {
          removed.add(c.s.it!.e.handle);
          count++;
        }
    }
    cluster = [];
  };
  for (const x of rest) {
    if (cluster.length) {
      const overlap = x.lo < hi - tol;
      const touch = Math.abs(x.lo - hi) <= tol;
      if ((overlap && combineOverlap) || (touch && combineEnd)) {
        cluster.push(x);
        hi = Math.max(hi, x.hi);
        continue;
      }
      flush();
    }
    cluster = [x];
    hi = x.hi;
  }
  flush();
  return count;
}

// ---------------------------------------------------------------------------
// 호
// ---------------------------------------------------------------------------

interface ArcItem {
  it: Item | null;
  fixed: boolean;
  full: boolean;
  c: { x: number; y: number };
  r: number;
  a0: number;
  sw: number;
  z: number;
  pk: string;
  rank: number;
}

function planArc(e: ArcEntity | CircleEntity): ArcPiece | null {
  const p = entityPath(e);
  const pc = p?.pieces[0];
  return pc && pc.k === 'arc' ? pc : null;
}

function arcOverlaps(
  items: Item[],
  tol: number,
  combineOverlap: boolean,
  combineEnd: boolean,
  removed: Set<string>,
  replaced: Map<string, Entity>,
  added: Entity[],
  keep: (e: Entity) => boolean = () => false,
  wide = false,
): number {
  const arcs: ArcItem[] = [];
  for (const it of items) {
    const e = it.e;
    if (e.type === 'ARC' || e.type === 'CIRCLE') {
      const pc = planArc(e);
      if (!pc) continue;
      const z = entityPath(e)!.z;
      const fixed = keep(e);
      arcs.push({ it: fixed ? null : it, fixed, full: e.type === 'CIRCLE', c: pc.c, r: pc.r, a0: normAngle(pc.a0), sw: Math.abs(pc.sw), z, pk: it.pk, rank: it.rank });
    } else if (e.type === 'LWPOLYLINE' && (wide || (!e.widths?.some((w) => w > 0) && !(e.constantWidth > 0)))) {
      // 높이는 WCS Z(178차): 고도(38)는 OCS 값이라 −Z 폴리선은 WCS Z = −고도다(DXF 참조서 OCS). 선 갈래(entityPath)·ARC 갈래와 같은 planZ —
      // 전에는 OCS 고도 그대로 견주어 고도가 0이 아닌 −Z 폴리선이 +고도 높이의 호를 덮인 것으로 지우고 같은 높이의 겹친 호는 남겼다
      const z = planZ(e.extrusion, e.elevation);
      for (const p of bulgePieces(lwVerts(e), e.closed, planProj(e.extrusion, e.elevation))) {
        if (p.k !== 'arc') continue;
        const a0 = p.sw >= 0 ? p.a0 : p.a0 + p.sw;
        arcs.push({ it: null, fixed: true, full: false, c: p.c, r: p.r, a0: normAngle(a0), sw: Math.abs(p.sw), z, pk: it.pk, rank: it.rank });
      }
    }
  }
  if (arcs.length < 2) return 0;
  // 같은 원끼리
  const groups: ArcItem[][] = [];
  const sorted = [...arcs].sort((p, q) => p.c.x - q.c.x);
  const used = new Set<ArcItem>();
  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i]!;
    if (used.has(a)) continue;
    const g = [a];
    used.add(a);
    for (let j = i + 1; j < sorted.length && sorted[j]!.c.x - a.c.x <= tol; j++) {
      const b = sorted[j]!;
      if (used.has(b) || b.pk !== a.pk || Math.abs(b.z - a.z) > tol || Math.abs(b.c.y - a.c.y) > tol || Math.abs(b.r - a.r) > tol) continue;
      g.push(b);
      used.add(b);
    }
    if (g.length > 1 && g.some((x) => !x.fixed)) groups.push(g);
  }
  let count = 0;
  for (const g of groups) count += cocircular(g, tol, combineOverlap, combineEnd, removed, replaced, added);
  return count;
}

function covers(y: ArcItem, x: ArcItem, at: number): boolean {
  if (y.full) return true;
  if (x.full) return false;
  return ccwFrom(y.a0, x.a0) + x.sw <= y.sw + at || (ccwFrom(y.a0, x.a0) >= TAU - at && x.sw <= y.sw + at);
}

function cocircular(g: ArcItem[], tol: number, combineOverlap: boolean, combineEnd: boolean, removed: Set<string>, replaced: Map<string, Entity>, added: Entity[]): number {
  const at = tol / Math.max(g[0]!.r, 1e-12);
  let count = 0;
  const gone = new Set<ArcItem>();
  for (const x of g) {
    if (x.fixed) continue;
    for (const y of g) {
      if (x === y || gone.has(y)) continue;
      if (!covers(y, x, at)) continue;
      const same = covers(x, y, at);
      if (same && !y.fixed && y.rank > x.rank) continue;
      gone.add(x);
      break;
    }
  }
  for (const x of gone) {
    removed.add(x.it!.e.handle);
    count++;
  }
  if (!combineOverlap && !combineEnd) return count;
  // 합치기: 먼저 고른 호부터 이어지는 호를 붙인다
  const rest = g.filter((x) => !gone.has(x) && !x.fixed && !x.full).sort((p, q) => p.rank - q.rank);
  const done = new Set<ArcItem>();
  for (const keep of rest) {
    if (done.has(keep)) continue;
    let a0 = keep.a0;
    let sw = keep.sw;
    const members = [keep];
    let grew = true;
    while (grew && sw < TAU - at) {
      grew = false;
      for (const o of rest) {
        if (o === keep || done.has(o) || members.includes(o)) continue;
        const ds = ccwFrom(a0, o.a0); // o의 시작이 지금 호 안(끝)인지
        const de = ccwFrom(o.a0, a0); // 지금 호의 시작이 o 안인지
        let ok = false;
        if (ds <= sw + at) {
          const touch = Math.abs(ds - sw) <= at;
          ok = touch ? combineEnd : combineOverlap;
          if (ok) sw = Math.max(sw, ds + o.sw);
        } else if (de <= o.sw + at) {
          const touch = Math.abs(de - o.sw) <= at;
          ok = touch ? combineEnd : combineOverlap;
          if (ok) {
            sw = Math.max(o.sw, de + sw);
            a0 = o.a0;
          }
        }
        if (ok) {
          members.push(o);
          grew = true;
        }
      }
    }
    if (members.length < 2) continue;
    for (const m of members) done.add(m);
    for (const m of members)
      if (m !== keep) {
        removed.add(m.it!.e.handle);
        count++;
      }
    const e = keep.it!.e as ArcEntity;
    if (sw >= TAU - at) {
      removed.add(e.handle);
      const c: CircleEntity = { type: 'CIRCLE', ...inherit(e), center: { x: keep.c.x, y: keep.c.y, z: keep.z }, radius: keep.r };
      added.push(c);
    } else {
      const ne: ArcEntity = { ...cloneEntity(e), center: { x: keep.c.x, y: keep.c.y, z: keep.z }, startAngle: normAngle(a0), endAngle: normAngle(a0 + sw) };
      delete ne.extrusion;
      replaced.set(e.handle, ne);
    }
  }
  return count;
}

// ---------------------------------------------------------------------------
// 폴리선 최적화
// ---------------------------------------------------------------------------

function optimizeLw(e: LwPolylineEntity, tol: number, ignoreWidths = false): { e: LwPolylineEntity; removed: number } | null {
  const vs = lwVertices(e);
  // 정점마다 폭이 다르면 건드리지 않는다(폭 무시면 합친 세그먼트는 앞 정점의 폭을 잇는다)
  if (!ignoreWidths && vs.some((v) => Math.abs(v.startWidth - vs[0]!.startWidth) > 1e-12 || Math.abs(v.endWidth - vs[0]!.startWidth) > 1e-12)) return null;
  let removed = 0;
  let changed = true;
  while (changed && vs.length > 2) {
    changed = false;
    const n = vs.length;
    // 길이 0 세그먼트
    for (let i = 0; i < vs.length && vs.length > 2; i++) {
      const j = i + 1 < vs.length ? i + 1 : e.closed ? 0 : -1;
      if (j < 0) continue;
      if (dist(vs[i]!, vs[j]!) <= tol) {
        if (j === 0) {
          vs.pop();
        } else {
          vs[i]!.bulge = vs[j]!.bulge;
          vs.splice(j, 1);
        }
        removed++;
        changed = true;
        break;
      }
    }
    if (changed) continue;
    // 일직선·같은 원 위의 정점
    const segs = e.closed ? n : n - 1;
    for (let i = 1; i < n && segs >= 2; i++) {
      if (!e.closed && i === n - 1) break;
      const prev = vs[i - 1]!;
      const cur = vs[i]!;
      const next = vs[(i + 1) % n]!;
      if (Math.abs(prev.bulge) < 1e-12 && Math.abs(cur.bulge) < 1e-12) {
        // 같은 방향으로 이어지고 가운데 정점이 양 끝을 잇는 직선 위
        const d1 = sub(cur, prev);
        const d2 = sub(next, cur);
        const L = dist(prev, next);
        if (L > 0 && dot(d1, d2) > 0 && Math.abs(cross(sub(next, prev), sub(cur, prev))) / L <= tol) {
          vs.splice(i, 1);
          removed++;
          changed = true;
          break;
        }
      } else if (Math.abs(prev.bulge) >= 1e-12 && Math.abs(cur.bulge) >= 1e-12 && Math.sign(prev.bulge) === Math.sign(cur.bulge)) {
        const s1 = bulgeToSweep(prev.bulge);
        const s2 = bulgeToSweep(cur.bulge);
        if (Math.abs(s1 + s2) >= TAU - 1e-9) continue;
        const c1 = bulgeCenter(prev, cur, prev.bulge);
        const c2 = bulgeCenter(cur, next, cur.bulge);
        if (!c1 || !c2) continue;
        if (dist(c1.c, c2.c) <= tol && Math.abs(c1.r - c2.r) <= tol) {
          prev.bulge = sweepToBulge(s1 + s2);
          vs.splice(i, 1);
          removed++;
          changed = true;
          break;
        }
      }
    }
  }
  if (!removed) return null;
  return { e: { ...cloneEntity(e), ...packLw(vs) }, removed };
}

function bulgeCenter(a: { x: number; y: number }, b: { x: number; y: number }, bulge: number): { c: { x: number; y: number }; r: number } | null {
  const L = dist(a, b);
  if (!(L > 0)) return null;
  const sw = bulgeToSweep(bulge);
  const r = L / (2 * Math.sin(Math.abs(sw) / 2));
  const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const h = r * Math.cos(Math.abs(sw) / 2);
  const d = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
  const n = { x: -d.y, y: d.x };
  const s = sw > 0 ? 1 : -1;
  return { c: { x: m.x + n.x * h * s, y: m.y + n.y * h * s }, r };
}
