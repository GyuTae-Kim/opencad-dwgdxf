/**
 * PDF 밑그림의 객체 스냅 자료(765차 — AutoCAD PDFOSNAP). PDF 쪽에서 그은 선만 골라 선 · 원호 · 타원 · 3차 베지에 조각으로 바꾸고,
 * 커서 둘레의 조각만 꺼낼 수 있게 상자 나무로 묶는다. 만드는 일은 워커(worker/pdfsnap.worker.ts), 찾는 일은 화면(app/snap-underlay.ts)이 한다.
 * 선과 호로 읽는 규칙, 쪽 안의 자르기는 PDFIMPORT와 같다(pdfgeom.ts). 좌표는 밑그림의 지역 좌표다(인치, 보이는 쪽의 왼쪽 아래가 원점).
 */
import type { Piece } from './geom/curve';
import { pieceBox } from './geom/curve';
import { type Chain, type Prim, chainOf, clipChain, ellipseOf, linkSubpaths } from './pdfgeom';
import type { PdfPageData } from './pdfimport';

/** 조각 종류(kind) */
export const SNAP_LINE = 0;
export const SNAP_ARC = 1;
export const SNAP_ELL = 2;
export const SNAP_CUBIC = 3;

/** 조각의 시작 · 끝이 끝점 스냅의 자리인지(ends의 비트). 매끈하게 이어진 베지에의 이음매는 끝점이 아니다 */
export const END_START = 1;
export const END_STOP = 2;

export interface PdfSnapGeo {
  kind: Uint8Array;
  ends: Uint8Array;
  /** 조각마다 num의 시작 자리. 선 x0 y0 x1 y1 · 호 cx cy r a0 중심각 · 타원 cx cy 켤레 반지름 둘 · 베지에 점 넷 */
  at: Uint32Array;
  num: Float64Array;
  /** 나무의 맨 아래 상자가 가리키는 조각 */
  order: Uint32Array;
  /** 상자 [x0, y0, x1, y1]: 맨 아래 층(조각마다 하나)부터 차례로 */
  boxes: Float64Array;
  /** 층마다 첫 상자의 번호(마지막은 상자의 수) */
  levels: Uint32Array;
}

/** 묶음 하나의 상자 수 */
export const FAN = 16;
const TAU = Math.PI * 2;
const INCH = 1 / 72;

type Cubic = Extract<Prim, { k: 'C' }>;
/** 이어진 두 베지에가 매끈한지(두 접선의 각이 1° 안). 접선은 이음매와 떨어진 첫 조종점으로 */
function smooth(a: Cubic, b: Cubic): boolean {
  const [x, y] = [a.x, a.y];
  const from = [a.x2, a.y2, a.x1, a.y1];
  const to = [b.x1, b.y1, b.x2, b.y2, b.x, b.y];
  const way = (l: readonly number[]): [number, number] => {
    for (let k = 0; k < l.length; k += 2) if (Math.hypot(l[k]! - x, l[k + 1]! - y) > 1e-3) return [l[k]! - x, l[k + 1]! - y];
    return [0, 0];
  };
  const [[px, py], [qx, qy]] = [way(from), way(to)];
  return Math.abs(px * qy - py * qx) <= Math.sin(Math.PI / 180) * Math.hypot(px, py) * Math.hypot(qx, qy) && px * qx + py * qy <= 0;
}

/** 쪽에서 그은 선 → 스냅 자료 */
export function pdfSnapGeo(page: PdfPageData): PdfSnapGeo {
  const kind: number[] = [];
  const ends: number[] = [];
  const at: number[] = [];
  const num: number[] = [];
  const put = (k: number, e: number, v: readonly number[]): void => {
    if (!v.every(Number.isFinite)) return;
    kind.push(k);
    ends.push(e);
    at.push(num.length);
    for (const x of v) num.push(x);
  };
  const chain = (c: Chain): void => {
    const el = ellipseOf(c);
    if (el) {
      const [mx, my] = [el.mx * INCH, el.my * INCH];
      put(SNAP_ELL, 0, [el.cx * INCH, el.cy * INCH, mx, my, -my * el.ratio, mx * el.ratio]);
      return;
    }
    const n = c.prims.length;
    /** 조각 i의 시작이 끝점인지(베지에끼리 매끈하게 이어진 자리가 아니면) */
    const joint = (i: number): boolean => {
      if (i === 0 && !c.closed) return true;
      const [a, b] = [c.prims[(i + n - 1) % n]!, c.prims[i % n]!];
      return !(a.k === 'C' && b.k === 'C' && smooth(a, b));
    };
    let x = c.x0;
    let y = c.y0;
    c.prims.forEach((p, i) => {
      const e = (joint(i) ? END_START : 0) | (i + 1 === n && !c.closed ? END_STOP : joint(i + 1) ? END_STOP : 0);
      if (p.k === 'L') put(SNAP_LINE, e, [x * INCH, y * INCH, p.x * INCH, p.y * INCH]);
      else if (p.k === 'A') put(SNAP_ARC, Math.abs(p.sweep) >= TAU - 1e-9 ? 0 : e, [p.cx * INCH, p.cy * INCH, p.r * INCH, p.a0, p.sweep]);
      else put(SNAP_CUBIC, e, [x * INCH, y * INCH, p.x1 * INCH, p.y1 * INCH, p.x2 * INCH, p.y2 * INCH, p.x * INCH, p.y * INCH]);
      x = p.x;
      y = p.y;
    });
  };
  for (const sh of page.shapes) {
    if (!sh.stroke) continue;
    let chains = linkSubpaths(sh.subpaths)
      .map(chainOf)
      .filter((c) => c.prims.length);
    for (const r of sh.clips ?? []) chains = chains.flatMap((c) => clipChain(c, r));
    for (const c of chains) if (c.prims.length) chain(c);
  }
  const g = { kind: Uint8Array.from(kind), ends: Uint8Array.from(ends), at: Uint32Array.from(at), num: Float64Array.from(num) };
  return { ...g, ...boxTree(kind.length, (i) => pieceBox(pieceAtIndex(g, i))) };
}

/** 상자들을 가까운 것끼리(Z 차례) 열여섯씩 묶은 나무. 블록의 객체도 이 나무로 찾는다(773차 — app/snap-block.ts) */
export type BoxTree = Pick<PdfSnapGeo, 'order' | 'boxes' | 'levels'>;
export function boxTree(n: number, boxOf: (i: number) => { minX: number; minY: number; maxX: number; maxY: number }): BoxTree {
  const levels = [0];
  for (let m = n, total = 0; m > 0; m = m > 1 ? Math.ceil(m / FAN) : 0) levels.push((total += m));
  const boxes = new Float64Array(levels[levels.length - 1]! * 4);
  const own = new Float64Array(n * 4);
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) {
    const b = boxOf(i);
    own.set([b.minX, b.minY, b.maxX, b.maxY], i * 4);
    x0 = Math.min(x0, b.minX);
    y0 = Math.min(y0, b.minY);
    x1 = Math.max(x1, b.maxX);
    y1 = Math.max(y1, b.maxY);
  }
  // 정렬 열쇠 = 가운데의 Z 차례 × 2^(번호의 비트) + 번호(2^53 안)
  const low = 2 ** Math.ceil(Math.log2(Math.max(2, n)));
  const bits = Math.min(15, Math.floor((53 - Math.log2(low)) / 2));
  const cell = (v: number, lo: number, hi: number): number => (hi > lo ? Math.min(2 ** bits - 1, Math.floor(((v - lo) / (hi - lo)) * 2 ** bits)) : 0);
  const keys = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const cx = cell((own[i * 4]! + own[i * 4 + 2]!) / 2, x0, x1);
    const cy = cell((own[i * 4 + 1]! + own[i * 4 + 3]!) / 2, y0, y1);
    let z = 0;
    for (let b = bits - 1; b >= 0; b--) z = z * 4 + ((cx >> b) & 1) * 2 + ((cy >> b) & 1);
    keys[i] = z * low + i;
  }
  keys.sort();
  const order = Uint32Array.from(keys, (k) => k % low);
  order.forEach((i, j) => boxes.set(own.subarray(i * 4, i * 4 + 4), j * 4));
  for (let l = 1; l + 1 < levels.length; l++)
    for (let i = levels[l]!; i < levels[l + 1]!; i++) {
      const from = levels[l - 1]! + (i - levels[l]!) * FAN;
      const to = Math.min(from + FAN, levels[l]!);
      const b = [Infinity, Infinity, -Infinity, -Infinity] as [number, number, number, number];
      for (let j = from; j < to; j++) {
        b[0] = Math.min(b[0], boxes[j * 4]!);
        b[1] = Math.min(b[1], boxes[j * 4 + 1]!);
        b[2] = Math.max(b[2], boxes[j * 4 + 2]!);
        b[3] = Math.max(b[3], boxes[j * 4 + 3]!);
      }
      boxes.set(b, i * 4);
    }
  return { order, boxes, levels: Uint32Array.from(levels) };
}

/** 나무에서 hit인 가지로만 내려가 만난 것. limit개를 넘으면 null */
export function climb(tree: BoxTree, hit: (x0: number, y0: number, x1: number, y1: number) => boolean, limit: number): number[] | null {
  const { levels, boxes, order } = tree;
  const top = levels.length - 2;
  const out: number[] = [];
  if (top < 0) return out;
  const stack: [number, number][] = [[top, levels[top]!]];
  for (let next = stack.pop(); next; next = stack.pop()) {
    const [l, i] = next;
    if (!hit(boxes[i * 4]!, boxes[i * 4 + 1]!, boxes[i * 4 + 2]!, boxes[i * 4 + 3]!)) continue;
    if (!l) {
      if (out.push(order[i]!) > limit) return null;
      continue;
    }
    const from = levels[l - 1]! + (i - levels[l]!) * FAN;
    for (let j = Math.min(from + FAN, levels[l]!) - 1; j >= from; j--) stack.push([l - 1, j]);
  }
  return out;
}

/** 한 번에 견주는 조각의 수: 긴 빗금이 쪽을 가득 덮어 상자로 거르지 못해도 커서가 멎지 않게 */
const LEAF_WORK = 20_000;

/** 네모에 상자가 닿고 ok가 받는 조각의 번호. limit개를 넘으면 거기서 그치고 full을 켠다. seen은 본 상자의 수 */
export function pdfPiecesIn(g: BoxTree, r: readonly [number, number, number, number], limit: number, ok: (i: number) => boolean = () => true): { ids: number[]; full: boolean; seen: number } {
  const ids: number[] = [];
  const top = g.levels.length - 2;
  let seen = 0;
  let work = 0;
  if (top < 0) return { ids, full: false, seen };
  const stack: [number, number][] = [[top, g.levels[top]!]];
  while (stack.length && work < LEAF_WORK) {
    const [l, i] = stack.pop()!;
    const o = i * 4;
    seen++;
    if (g.boxes[o]! > r[2] || g.boxes[o + 2]! < r[0] || g.boxes[o + 1]! > r[3] || g.boxes[o + 3]! < r[1]) continue;
    if (l === 0) {
      work++;
      if (!ok(g.order[i]!)) continue;
      if (ids.length >= limit) return { ids, full: true, seen };
      ids.push(g.order[i]!);
      continue;
    }
    const from = g.levels[l - 1]! + (i - g.levels[l]!) * FAN;
    for (let j = Math.min(from + FAN, g.levels[l]!) - 1; j >= from; j--) stack.push([l - 1, j]);
  }
  return { ids, full: false, seen };
}

/** 조각 하나(지역 좌표) */
export function pieceAtIndex(g: Pick<PdfSnapGeo, 'kind' | 'at' | 'num'>, i: number): Piece {
  const o = g.at[i]!;
  const v = (k: number): number => g.num[o + k]!;
  const p = (k: number): { x: number; y: number } => ({ x: v(k), y: v(k + 1) });
  switch (g.kind[i]) {
    case SNAP_LINE:
      return { k: 'line', a: p(0), b: p(2) };
    case SNAP_ARC:
      return { k: 'arc', c: p(0), r: v(2), a0: v(3), sw: v(4) };
    case SNAP_ELL:
      return { k: 'ell', c: p(0), u: p(2), v: p(4), t0: 0, dt: TAU };
    default:
      return { k: 'nurbs', n: { degree: 3, knots: [0, 0, 0, 0, 1, 1, 1, 1], ctrl: [0, 2, 4, 6].map((k) => ({ ...p(k), z: 0 })) }, u0: 0, u1: 1 };
  }
}
