/**
 * 꼭 같은 자리에 두 번 그린 것 찾기(도면층 물량표 — 783차). 화면과 앱을 모른다.
 *
 *  - 같은 것인지는 점 사이의 거리로 정한다: 마디마다 끝과 가운데의 점이 모두 100만분의 1(도면 단위) 안에 있어야 한다. AutoCAD OVERKILL의 처음 공차와 같다.
 *    작은 그림에서는 그림의 크기만큼 줄이고, 원점에서 아주 먼 자리에서는 셈의 끝자리만큼 늘린다(블록에 넣어 돌리고 늘린 것은 그냥 그린 것과 끝자리가 다르다)
 *  - 견줄 짝은 표식으로 찾는다: 점들의 가운데와 퍼진 정도의 여섯 수를 칸으로 나눈다. 한 점이 조금 달라도 이 수들은 그만큼만 달라지므로, 칸의 금에 가까운 수만
 *    옆 칸도 본다. 좌표마다 반올림해 견주면 점이 많을수록 하나쯤은 금에 걸려 놓치고, 먼 좌표에서는 칸이 굵어 비켜 그린 것까지 같다고 한다
 *  - 마디의 차례와 도는 쪽은 달라도 된다. 온 원과 타원은 시작점이 달라도 된다
 *  - 일의 양: 객체마다 마디의 수와, 표식이 같은 앞엣것 하나를 다시 펴서 견주는 일. 앞엣것은 객체와 변환만 간직하고 점은 간직하지 않는다
 */
import type { Entity, HatchEntity, Vec3 } from '../core/model';
import { type Mat, apply, applyDir, withOcs } from '../geom/matrix';
import { hatchPathPieces } from './geom/bpoly';
import { type Piece, pieceAt } from './geom/curve';
import { nurbsPoint } from './geom/nurbs';
import { entityPath } from './geom/path';
import { elementCount, elementPoint, outerElements, segmentCount } from './mline/geom';

/** 모양 하나. 마디마다: 곧은 것은 두 끝, 굽은 것은 두 끝과 그 사이의 셋, 온 원과 타원은 가운데와 퍼진 꼴, 블록은 원점과 두 축의 끝 */
export interface Trace {
  kinds: number[];
  /** 마디의 수들이 시작하는 자리 */
  at: number[];
  v: number[];
  /** 원과 원호마다 가운데 · 서로 수직인 두 반지름 · 시작 각 · 도는 각의 열한 수(overlaps.ts가 본다) */
  rings: number[];
}
export const STRAIGHT = 0;
const [CURVED, ROUND, PLACED] = [1, 2, 3];
/** 놓인 블록의 축을 재는 길이: 배율과 각이 10억분의 1까지 같아야 같은 자리다 */
const AXIS = 1000;

const start = (t: Trace, kind: number): void => {
  t.kinds.push(kind);
  t.at.push(t.v.length);
};
const push = (t: Trace, p: Vec3): void => void t.v.push(p.x, p.y, p.z);

function straight(t: Trace, a: Vec3, b: Vec3): void {
  start(t, STRAIGHT);
  push(t, a);
  push(t, b);
}
function curved(t: Trace, at: (k: number) => Vec3): void {
  start(t, CURVED);
  for (const k of [0, 1, 0.5, 0.25, 0.75]) push(t, at(k));
}
/** 가운데 c와 서로 짝인 두 반지름 u · v: 시작점과 도는 쪽이 달라도 uuᵀ + vvᵀ는 같다 */
function round(t: Trace, c: Vec3, u: Vec3, v: Vec3): void {
  start(t, ROUND);
  push(t, c);
  const r = Math.sqrt(u.x * u.x + u.y * u.y + u.z * u.z + v.x * v.x + v.y * v.y + v.z * v.z) || 1;
  t.v.push((u.x * u.x + v.x * v.x) / r, (u.y * u.y + v.y * v.y) / r, (u.z * u.z + v.z * v.z) / r, (u.x * u.y + v.x * v.y) / r, (u.x * u.z + v.x * v.z) / r, (u.y * u.z + v.y * v.z) / r);
}
/** 놓고도 원인 것만 적는다 */
function ring(t: Trace, c: Vec3, u: Vec3, v: Vec3, from: number, sweep: number): void {
  const [uu, vv, uv] = [u.x * u.x + u.y * u.y + u.z * u.z, v.x * v.x + v.y * v.y + v.z * v.z, u.x * v.x + u.y * v.y + u.z * v.z];
  if (Math.abs(uu - vv) <= 1e-9 * uu && Math.abs(uv) <= 1e-9 * uu) t.rings.push(c.x, c.y, c.z, u.x, u.y, u.z, v.x, v.y, v.z, from, sweep);
}
const isFull = (sweep: number): boolean => Math.abs(sweep) >= 2 * Math.PI - 1e-9;

/** 한 평면에 놓인 조각들(그 평면의 좌표, 높이 z) */
function flat(t: Trace, pieces: readonly Piece[], m: Mat, z: number): void {
  for (const p of pieces) {
    if (p.k === 'line') {
      straight(t, apply(m, p.a.x, p.a.y, z), apply(m, p.b.x, p.b.y, z));
      continue;
    }
    if (p.k === 'arc') ring(t, apply(m, p.c.x, p.c.y, z), applyDir(m, p.r, 0), applyDir(m, 0, p.r), p.a0, p.sw);
    if (p.k === 'arc' && isFull(p.sw)) round(t, apply(m, p.c.x, p.c.y, z), applyDir(m, p.r, 0), applyDir(m, 0, p.r));
    else if (p.k === 'ell' && isFull(p.dt)) round(t, apply(m, p.c.x, p.c.y, z), applyDir(m, p.u.x, p.u.y), applyDir(m, p.v.x, p.v.y));
    else
      curved(t, (k) => {
        const q = pieceAt(p, k);
        return apply(m, q.x, q.y, z);
      });
  }
}

const rims = new WeakMap<HatchEntity, Piece[]>();

/** 변환 m으로 놓은 객체의 모양. 그려지지 않으면 비었다 */
function traceOf(e: Entity, m: Mat): Trace {
  const t: Trace = { kinds: [], at: [], v: [], rings: [] };
  switch (e.type) {
    case 'INSERT':
      start(t, PLACED);
      push(t, apply(m, 0, 0, 0));
      push(t, apply(m, AXIS, 0, 0));
      push(t, apply(m, 0, AXIS, 0));
      break;
    case 'LINE':
      straight(t, apply(m, e.start.x, e.start.y, e.start.z), apply(m, e.end.x, e.end.y, e.end.z));
      break;
    case 'MLINE': {
      // 지나간 길과 가장 바깥의 두 줄: 폭이나 자리맞추기가 다르면 다른 것이다
      const n = e.vertices.length;
      const outer = elementCount(e) ? outerElements(e) : null;
      for (let i = 0; i < segmentCount(e); i++) {
        const [a, b] = [e.vertices[i]!.position, e.vertices[(i + 1) % n]!.position];
        straight(t, apply(m, a.x, a.y, a.z), apply(m, b.x, b.y, b.z));
        for (const k of outer ? [outer.min, outer.max] : []) {
          const [p, q] = [elementPoint(e, i, k), elementPoint(e, (i + 1) % n, k)];
          straight(t, apply(m, p.x, p.y, a.z), apply(m, q.x, q.y, b.z));
        }
      }
      break;
    }
    case 'HATCH':
    case 'MPOLYGON': {
      let rim = rims.get(e);
      if (!rim) rims.set(e, (rim = e.paths.flatMap((p) => hatchPathPieces(p))));
      flat(t, rim, withOcs(m, e.extrusion), e.elevation);
      break;
    }
    case 'ELLIPSE': {
      const [pc] = entityPath(e)?.pieces ?? [];
      if (pc?.k !== 'ell') break;
      const n = e.extrusion ?? { x: 0, y: 0, z: 1 };
      const { x, y, z } = e.majorAxis;
      const [c, u, v] = [apply(m, e.center.x, e.center.y, e.center.z), applyDir(m, x, y, z), applyDir(m, (n.y * z - n.z * y) * e.ratio, (n.z * x - n.x * z) * e.ratio, (n.x * y - n.y * x) * e.ratio)];
      ring(t, c, u, v, pc.t0, pc.dt);
      if (isFull(pc.dt)) round(t, c, u, v);
      else
        curved(t, (k) => {
          const [cos, sin] = [Math.cos(pc.t0 + pc.dt * k), Math.sin(pc.t0 + pc.dt * k)];
          return { x: c.x + u.x * cos + v.x * sin, y: c.y + u.y * cos + v.y * sin, z: c.z + u.z * cos + v.z * sin };
        });
      break;
    }
    case 'SPLINE':
      for (const p of entityPath(e, true)?.pieces ?? [])
        if (p.k === 'nurbs')
          curved(t, (k) => {
            const q = nurbsPoint(p.n, p.u0 + (p.u1 - p.u0) * k);
            return apply(m, q.x, q.y, q.z);
          });
      break;
    default: {
      if (e.type === 'POLYLINE' && e.kind !== '2d') {
        for (const p of entityPath(e, true)?.pieces ?? []) if (p.k === 'line') straight(t, apply(m, p.a.x, p.a.y, p.za), apply(m, p.b.x, p.b.y, p.zb));
        break;
      }
      const path = entityPath({ ...e, extrusion: undefined });
      if (path) flat(t, path.pieces, withOcs(m, e.extrusion), path.z);
    }
  }
  return t;
}

const near3 = (a: readonly number[], i: number, b: readonly number[], j: number, tol: number): boolean => Math.abs(a[i]! - b[j]!) <= tol && Math.abs(a[i + 1]! - b[j + 1]!) <= tol && Math.abs(a[i + 2]! - b[j + 2]!) <= tol;

/** 마디 하나가 같은지. 굽은 것의 점은 두 끝 · 가운데 · 4분의 1 · 4분의 3의 차례 */
function sameBit(a: Trace, i: number, b: Trace, j: number, tol: number): boolean {
  const kind = a.kinds[i]!;
  if (kind !== b.kinds[j]) return false;
  const [p, q] = [a.at[i]!, b.at[j]!];
  const [v, w] = [a.v, b.v];
  if (kind === ROUND || kind === PLACED) return near3(v, p, w, q, tol) && near3(v, p + 3, w, q + 3, tol) && near3(v, p + 6, w, q + 6, tol);
  if (near3(v, p, w, q, tol) && near3(v, p + 3, w, q + 3, tol) && (kind === STRAIGHT || (near3(v, p + 6, w, q + 6, tol) && near3(v, p + 9, w, q + 9, tol) && near3(v, p + 12, w, q + 12, tol)))) return true;
  return near3(v, p, w, q + 3, tol) && near3(v, p + 3, w, q, tol) && (kind === STRAIGHT || (near3(v, p + 6, w, q + 6, tol) && near3(v, p + 9, w, q + 12, tol) && near3(v, p + 12, w, q + 9, tol)));
}

/** 두 모양이 같은지. 이어진 다음 마디부터 맞춰 보므로 시작점과 도는 쪽이 달라도 한 번에 훑는다. 짝이 없는 마디가 나오면 바로 그친다 */
function sameTrace(a: Trace, b: Trace, tol: number): boolean {
  const n = a.kinds.length;
  if (n !== b.kinds.length) return false;
  if (n === 1) return sameBit(a, 0, b, 0, tol);
  const used = new Uint8Array(n);
  let [last, step] = [-1, 1];
  for (let i = 0; i < n; i++) {
    let j = (last + step + n) % n;
    if (last < 0 || used[j] || !sameBit(a, i, b, j, tol)) {
      j = 0;
      while (j < n && (used[j] || !sameBit(a, i, b, j, tol))) j++;
      if (j === n) return false;
      if (last >= 0) step = (last + 1) % n === j ? 1 : (last - 1 + n) % n === j ? -1 : step;
    }
    used[j] = 1;
    last = j;
  }
  return true;
}

/** 표식이 되는 여섯 수와 그 크기: 점들의 가운데, 퍼진 정도, 퍼진 꼴 둘. 모두 길이이고, 점이 d만큼 다르면 그 몇 배 안에서만 다르다 */
interface Shape {
  f: number[];
  size: number;
}
function shapeOf(t: Trace): Shape {
  const { v, kinds, at } = t;
  // 첫 점에서 잰다: 점이 많고 원점에서 멀어도 더한 끝자리가 쌓이지 않는다
  const [ox, oy, oz] = [v[0]!, v[1]!, v[2]!];
  let [n, x, y, z] = [0, 0, 0, 0];
  const points = (visit: (i: number) => void): void => {
    for (let k = 0; k < kinds.length; k++) {
      const [p, kind] = [at[k]!, kinds[k]!];
      visit(p);
      if (kind === ROUND) continue;
      visit(p + 3);
      if (kind !== STRAIGHT) visit(p + 6);
    }
  };
  points((i) => {
    n++;
    x += v[i]! - ox;
    y += v[i + 1]! - oy;
    z += v[i + 2]! - oz;
  });
  [x, y, z] = [ox + x / n, oy + y / n, oz + z / n];
  let [xx, yy, zz, xy] = [0, 0, 0, 0];
  points((i) => {
    const [a, b, c] = [v[i]! - x, v[i + 1]! - y, v[i + 2]! - z];
    xx += a * a;
    yy += b * b;
    zz += c * c;
    xy += a * b;
  });
  for (let k = 0; k < kinds.length; k++)
    if (kinds[k] === ROUND) {
      const p = at[k]! + 3;
      const r = v[p]! + v[p + 1]! + v[p + 2]!;
      xx += (r * v[p]!) / 2;
      yy += (r * v[p + 1]!) / 2;
      zz += (r * v[p + 2]!) / 2;
      xy += (r * v[p + 3]!) / 2;
    }
  const s = Math.sqrt((xx + yy + zz) / n);
  return { f: [x, y, z, s, s ? xx / n / s : 0, s ? xy / n / s : 0], size: Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) + s };
}

/** 셈의 끝자리: 겹겹의 돌림과 배율에서 쌓이는 것까지(2⁻⁵²의 여덟 배) */
const ULPS = 2 ** -49;
/** 크기가 2^k 안인 모양의 공차: 100만분의 1, 작은 그림은 크기의 1,600만분의 1, 먼 자리는 끝자리 */
const slackOf = (k: number): number => Math.max(ULPS * 2 ** k, Math.min(2 ** -20, 2 ** (k - 24)));
/** 표식의 칸은 공차의 이만큼 배 */
const CELL = 4096;
/** 칸의 금이 어림수(정수 · 0.5)에 놓이지 않게 수마다 비킨 만큼 */
const OFF = [0.27, 0.41, 0.36, 0.58, 0.44, 0.63];
/** 수 여섯이 금에서 이보다(칸에 대한 비율) 가까우면 옆 칸도 본다 */
const EDGE = 1 / 256;

function mix(h: number, v: number): number {
  h = Math.imul(h ^ v, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return h ^ (h >>> 16);
}

/** 본 것들. 변환은 겹치지 않게 한 번씩만 간직하고 번호로 부른다 */
export class Twins {
  private readonly first = new Map<number, number>();
  private readonly next: number[] = [];
  private readonly ents: Entity[] = [];
  private readonly seeds: number[] = [];
  private readonly mats: number[] = [];
  private readonly noise: number[] = [];
  private readonly pages: Float64Array[] = [];
  private count = 0;
  private readonly names = new Map<string, number>();
  /** 앞엣것들의 끝자리가 칸에 대해 가장 컸던 비율 */
  private edge = EDGE;
  /** 마지막에 물은 것의 모양과 공차. 처음 본 것이면 적어 둔 번호 */
  last: { t: Trace; tol: number; id: number } | null = null;
  /** had가 참일 때 같다고 한 앞엣것의 번호 */
  match = -1;

  /** 변환을 적어 두고 번호를 돌려준다 */
  keep(m: Mat): number {
    const [page, at] = [this.count >> 10, (this.count & 1023) * 12];
    if (!at) this.pages.push(new Float64Array(12 * 1024));
    this.pages[page]!.set(m, at);
    return this.count++;
  }
  /** 적어 둔 객체와 놓은 변환 */
  kept(id: number): { e: Entity; m: Mat } {
    return { e: this.ents[id]!, m: this.mat(this.mats[id]!) };
  }
  private mat(id: number): Mat {
    const at = (id & 1023) * 12;
    return this.pages[id >> 10]!.slice(at, at + 12);
  }

  /** seed의 것 가운데 앞에 같은 자리의 것이 있었는지. 처음이면 적어 둔다. m = 놓은 변환(번호 id), far = 거기까지 오며 더한 옮김의 크기. 그려지지 않는 것은 null */
  had(seed: string, e: Entity, m: Mat, id: number, far: number): boolean | null {
    const t = traceOf(e, m);
    if (!t.kinds.length) return null;
    let no = this.names.get(seed);
    if (no === undefined) this.names.set(seed, (no = this.names.size));
    const { f, size } = shapeOf(t);
    const noise = ULPS * (far + size);
    const level = Math.ceil(Math.log2(size || 1));
    this.last = { t, tol: Math.max(slackOf(level), noise), id: this.ents.length };
    this.edge = Math.min(0.5, Math.max(this.edge, (8 * noise) / (CELL * slackOf(level))));
    const seen = (k: number): boolean => this.look(no, f, k, (i) => sameTrace(t, traceOf(this.ents[i]!, this.mat(this.mats[i]!)), Math.max(slackOf(k), noise, this.noise[i]!)));
    if (seen(level)) return true;
    // 크기가 2의 거듭제곱에 걸쳤으면 이웃한 칸 크기로도 본다
    const rim = (this.edge * CELL * slackOf(level)) / 2 ** level;
    const part = size / 2 ** level;
    if ((part > 1 - rim && seen(level + 1)) || (part < 0.5 + rim && seen(level - 1))) return true;
    const i = this.ents.length;
    this.ents.push(e);
    this.seeds.push(no);
    this.mats.push(id);
    this.noise.push(noise);
    const key = this.keyOf(no, level, this.cells(f, level));
    this.next.push(this.first.get(key) ?? -1);
    this.first.set(key, i);
    return false;
  }

  private cells(f: readonly number[], k: number): number[] {
    const cell = CELL * slackOf(k);
    return f.map((v, i) => Math.floor(v / cell + OFF[i]!));
  }
  private keyOf(seed: number, k: number, cells: readonly number[]): number {
    let [a, b] = [mix(seed + 1, k), mix(~seed, k + 77)];
    for (const c of cells) {
      const [lo, hi] = [c >>> 0, Math.floor(c / 4294967296)];
      a = mix(mix(a, lo), hi);
      b = mix(mix(b, hi), lo);
    }
    return (a >>> 0) * 2097152 + ((b >>> 0) & 2097151);
  }

  /** 그 표식의 칸과, 금에 가까운 수의 옆 칸에서 same인 것을 찾는다 */
  private look(seed: number, f: readonly number[], k: number, same: (i: number) => boolean): boolean {
    const cell = CELL * slackOf(k);
    const base = this.cells(f, k);
    const beside: [number, number][] = [];
    f.forEach((v, i) => {
      const part = v / cell + OFF[i]! - base[i]!;
      if (part < this.edge) beside.push([i, -1]);
      else if (part > 1 - this.edge) beside.push([i, 1]);
    });
    for (let mask = 0; mask < 1 << beside.length; mask++) {
      const at = [...base];
      beside.forEach(([i, d], b) => {
        if (mask & (1 << b)) at[i]! += d;
      });
      for (let i = this.first.get(this.keyOf(seed, k, at)) ?? -1; i >= 0; i = this.next[i]!) if (this.seeds[i] === seed && same(i)) return (this.match = i) >= 0;
    }
    return false;
  }
}
