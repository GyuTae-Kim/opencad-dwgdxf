/**
 * 두 도면의 모형 공간 객체 맞추기(도면 비교).
 *
 * 1. 핸들: 두 파일이 같은 계보(한 도면을 고쳐 저장한 것)면 같은 핸들끼리 먼저 본다. 서명이 같으면 차이 없음.
 * 2. 허용 오차 격자(grid.ts): 남은 객체는 서명 열쇠 → 대표점·크기의 격자 칸으로 나누고 이웃 칸만 확인한다. 그래서 O(n²)가
 *    아니다. 같은 객체를 지우고 다시 그린 것도 여기서 맞는다.
 * 3. 남은 것: 현재 도면에서만 / 비교 도면에서만. 같은 계보이고 같은 핸들이 양쪽에 남았으면 "바뀐 쌍".
 *
 * 블록 참조는 블록 정의의 내용(같은 방법으로 맞춘 객체 묶음과 기준점)까지 같아야 같다. 익명 블록(*U 등)은
 * 이름이 파일마다 달라도 내용이 같으면 같다.
 *
 * 현재 도면에서 끄거나 동결한 도면층의 객체는 비교 결과에서 뺀다(AutoCAD 도움말 — 762차). 그 도면층이 현재 도면에 없으면 비교 도면의
 * 상태로 본다(그 객체는 화면에도 보이지 않는다).
 */
import type { CadDocument, Entity } from '../../core/model';
import { MODEL_SPACE, tableKey } from '../../core/model';
import { type CompareOptions, type Signature, entitySignature, isCompared, lineAnchor, near, nearSignature, onGround, onHiddenLayer, sameLine } from './signature';
import { pairUp } from './grid';
import { isChangeMark } from './marks';
import { sameXrefPath } from './xrefpath';

export interface CompareResult {
  /** 현재 도면에만 있는 객체 핸들(모형 공간 최상위) */
  onlyCurrent: string[];
  /** 비교 도면에만 있는 객체 핸들 */
  onlyCompare: string[];
  /** 차이 없는 객체 쌍 수 */
  common: number;
  /** 차이 없는 쌍 가운데 핸들이 다른 것 [현재, 비교](785차 — 두 도면의 핸들을 믿을 수 있는지 가린다) */
  renamed: [string, string][];
  /** 필터(문자·해치)로 비교하지 않은 객체 수 */
  filtered: { current: number; compare: number };
  /** 현재 도면에서 끄거나 동결한 도면층이라 비교하지 않은 객체 수(두 도면 합) */
  hidden: number;
  /** 바뀐 것 목록이 도면에 넣은 표 · 번호 · 구름이라 비교하지 않은 객체 수(두 도면 합, 786차) */
  marks: number;
  /** 같은 계보에서 같은 핸들이 바뀐 쌍 [현재, 비교] */
  modified: [string, string][];
  /** 같은 계보(핸들을 공유)로 보았는지 */
  sameLineage: boolean;
  /** 핸들로 맞춘 수 */
  byHandle: number;
  /** 걸린 시간(ms) */
  ms: number;
}

interface MatchOut {
  /** a[i]와 짝인 b 번호(-1 = 짝 없음) */
  pairA: Int32Array;
  pairB: Int32Array;
  byHandle: number;
}

/** 서명을 문서별로 기억한다(블록 안 객체는 여러 번 쓰인다) */
class Side {
  readonly sigs = new WeakMap<Entity, Signature>();
  /** 익명 블록 이름 → 내용 지문 */
  readonly digests = new Map<string, string>();
  private readonly flats = new Map<string, boolean>();
  constructor(readonly doc: CadDocument) {}

  /** 블록이 Z = 0 평면 위에만 그리는지. 블록마다 한 번만 센다 */
  readonly flat = (block: string): boolean => {
    const memo = this.flats.get(block);
    if (memo !== undefined) return memo;
    // 자기 참조면 아니라고 본다
    this.flats.set(block, false);
    const def = this.doc.blocks.get(block);
    const r = !!def && !(def.flags & 4) && !def.basePoint.z && def.entities.every((e) => onGround(e, this.flat));
    this.flats.set(block, r);
    return r;
  };
}

export class DrawingComparer {
  readonly tol: number;
  private readonly a: Side;
  private readonly b: Side;
  private readonly blockMemo = new Map<string, boolean>();
  private readonly busy = new Set<string>();

  constructor(
    current: CadDocument,
    compare: CadDocument,
    readonly opt: CompareOptions,
  ) {
    this.tol = 10 ** -Math.max(0, Math.min(14, Math.round(opt.tolerance)));
    this.a = new Side(current);
    this.b = new Side(compare);
  }

  private sig(side: Side, e: Entity, top: boolean): Signature {
    let s = side.sigs.get(e);
    if (!s) {
      s = entitySignature(e, this.opt, side.doc, top);
      // 익명 블록은 이름으로 가를 수 없으니 내용 지문을 열쇠에 넣는다: 한 점에 놓인 익명 블록이 많아도 서로 하나씩 견주지 않는다
      if (s.block?.startsWith('*')) s.key += `\u0001${this.digest(side, s.block)}`;
      // 뒤집어 적은 블록 참조는 Z 배율도 반대지만, 평평한 블록이면 그림에 드러나지 않는다(777차)
      if (s.block !== null && s.nums[5]! < 0 && side.flat(s.block)) s.nums[5] = -s.nums[5]!;
      side.sigs.set(e, s);
    }
    return s;
  }

  /** 객체의 서명. side 0 = 첫 도면, 1 = 둘째 도면. 바뀐 것 목록이 옮긴 사본을 견줄 때도 쓴다(785차) */
  signature(side: 0 | 1, e: Entity): Signature {
    return this.sig(side ? this.b : this.a, e, true);
  }

  /** 블록 내용의 지문(객체 서명 열쇠들의 합 — 차례와 상관없다). 정의가 같으면 지문도 같다 */
  private digest(side: Side, name: string): string {
    const memo = side.digests.get(name);
    if (memo !== undefined) return memo;
    // 자기 참조
    side.digests.set(name, 'c');
    const def = side.doc.blocks.get(name);
    let n = 0;
    let h = 0;
    for (const e of def?.entities ?? []) {
      if (!isCompared(e, this.opt, true)) continue;
      n++;
      h = (h + hashText(this.sig(side, e, false).key)) >>> 0;
    }
    const d = `${n}:${h.toString(16)}`;
    side.digests.set(name, d);
    return d;
  }

  /** 열쇠가 같은 두 서명이 같은지(블록 내용 포함) */
  private same(x: Signature, y: Signature): boolean {
    if (!nearSignature(x, y, this.tol)) return false;
    if (x.block !== null || y.block !== null) return this.blockEqual(x.block ?? '', y.block ?? '');
    return true;
  }

  /** 현재 도면의 블록 nameA와 비교 도면의 블록 nameB의 정의가 같은지 */
  blockEqual(nameA: string, nameB: string): boolean {
    const k = `${nameA}\u0000${nameB}`;
    const memo = this.blockMemo.get(k);
    if (memo !== undefined) return memo;
    // 자기 참조 블록: 비교 중인 쌍은 같다고 본다
    if (this.busy.has(k)) return true;
    this.busy.add(k);
    let eq: boolean;
    try {
      eq = this.blockEqualNow(nameA, nameB);
    } finally {
      this.busy.delete(k);
    }
    this.blockMemo.set(k, eq);
    return eq;
  }

  private blockEqualNow(nameA: string, nameB: string): boolean {
    const da = this.a.doc.blocks.get(tableKey(nameA));
    const db = this.b.doc.blocks.get(tableKey(nameB));
    if (!da || !db) return !da && !db;
    // 외부 참조는 경로로
    if (da.flags & 4 || db.flags & 4) return !!(da.flags & 4) === !!(db.flags & 4) && sameXrefPath(da.xrefPath ?? '', db.xrefPath ?? '');
    const t = this.tol;
    if (!near(da.basePoint.x, db.basePoint.x, t) || !near(da.basePoint.y, db.basePoint.y, t) || !near(da.basePoint.z ?? 0, db.basePoint.z ?? 0, t)) return false;
    const la = da.entities.filter((e) => isCompared(e, this.opt, true));
    const lb = db.entities.filter((e) => isCompared(e, this.opt, true));
    if (la.length !== lb.length) return false;
    const m = this.match(la, lb);
    for (let i = 0; i < m.pairA.length; i++) if (m.pairA[i]! < 0) return false;
    return true;
  }

  /** 남은 무한선을 기준점과 상관없이 짝짓는다(766차 — 선을 따라 옮겨도 같은 그림인데 양쪽의 차이로 나왔다) */
  private pairLines(sa: readonly Signature[], sb: readonly Signature[], pairA: Int32Array): void {
    const la = loneLines(sa, (i) => pairA[i]! >= 0);
    if (!la.length) return;
    const used = new Set(pairA);
    const lb = loneLines(sb, (j) => used.has(j));
    if (!lb.length) return;
    pairUp(la, lb, this.tol, (x, y) => sameLine(x.s, y.s, this.tol)).forEach((j, i) => {
      if (j >= 0) pairA[la[i]!.i] = lb[j]!.i;
    });
  }

  /** 두 객체 목록을 맞춘다: 같은 핸들끼리 먼저, 남은 것은 격자로. top은 블록 안이 아닌 공간의 객체 */
  match(la: readonly Entity[], lb: readonly Entity[], top = false): MatchOut {
    const nA = la.length;
    const nB = lb.length;
    const sa = la.map((e) => this.sig(this.a, e, top));
    const sb = lb.map((e) => this.sig(this.b, e, top));
    const pairA = new Int32Array(nA).fill(-1);
    const pairB = new Int32Array(nB).fill(-1);
    let byHandle = 0;
    if (nA && nB) {
      const idx = new Map<string, number>();
      for (let j = 0; j < nB; j++) {
        const h = lb[j]!.handle;
        if (h) idx.set(h, j);
      }
      for (let i = 0; i < nA; i++) {
        const h = la[i]!.handle;
        if (!h) continue;
        const j = idx.get(h);
        if (j === undefined || pairB[j]! >= 0) continue;
        const x = sa[i]!;
        const y = sb[j]!;
        if (x.key === y.key && this.same(x, y)) {
          pairA[i] = j;
          pairB[j] = i;
          byHandle++;
        }
      }
    }
    if (byHandle < Math.min(nA, nB)) {
      pairUp(sa, sb, this.tol, (x, y) => this.same(x, y), pairA);
      this.pairLines(sa, sb, pairA);
    }
    pairB.fill(-1);
    for (let i = 0; i < nA; i++) if (pairA[i]! >= 0) pairB[pairA[i]!] = i;
    return { pairA, pairB, byHandle };
  }
}

/** 짝을 찾지 못한 서명 가운데 무한선 */
function loneLines(list: readonly Signature[], paired: (i: number) => boolean) {
  const out: { i: number; s: Signature; key: string; ax: number; ay: number; az: number }[] = [];
  list.forEach((s, i) => {
    const at = s.turn === 'xline' && !paired(i) ? lineAnchor(s) : null;
    if (at) out.push({ i, s, ...at });
  });
  return out;
}

/** 글의 지문(FNV-1a) */
function hashText(t: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** 비교 결과에서 뺄 도면층: 현재 도면에서 끄거나 동결한 것(현재 도면에 없는 도면층은 비교 도면의 상태) */
export function hiddenLayers(current: CadDocument, compare: CadDocument): ((layer: string) => boolean) | undefined {
  const hidden = new Set<string>();
  for (const [k, l] of compare.layers) if (!current.layers.has(k) && (l.off || l.frozen)) hidden.add(k);
  for (const [k, l] of current.layers) if (l.off || l.frozen) hidden.add(k);
  return hidden.size ? (layer) => hidden.has(tableKey(layer)) : undefined;
}

/** 공간의 최상위 객체(모형 공간이 기본) */
export function spaceEntities(doc: CadDocument, space = MODEL_SPACE): Entity[] {
  return doc.blocks.get(tableKey(space))?.entities ?? [];
}

/** 배치(도면 공간)에 있는 객체 수(뷰포트 빼고) — 비교는 모형 공간만 한다 */
export function layoutEntityCount(doc: CadDocument): number {
  let n = 0;
  for (const l of doc.layouts) {
    const k = tableKey(l.blockName);
    if (k !== MODEL_SPACE) for (const e of doc.blocks.get(k)?.entities ?? []) if (e.type !== 'VIEWPORT') n++;
  }
  return n;
}

function fingerprint(doc: CadDocument): string {
  const v = doc.header.get('$FINGERPRINTGUID');
  return typeof v === 'string' ? v.trim().toUpperCase() : '';
}

/**
 * 두 도면의 모형 공간 비교.
 * current는 지금 도면, compare는 비교할 도면. 두 문서 모두 바꾸지 않는다.
 */
export function compareDrawings(current: CadDocument, compare: CadDocument, options: CompareOptions, space = MODEL_SPACE): CompareResult {
  const t0 = performance.now();
  const opt: CompareOptions = { ...options, hiddenLayer: options.hiddenLayer ?? hiddenLayers(current, compare) };
  const c = new DrawingComparer(current, compare, opt);
  const allA = spaceEntities(current, space);
  const allB = spaceEntities(compare, space);
  const la = allA.filter((e) => e.type !== 'VIEWPORT' && isCompared(e, opt));
  const lb = allB.filter((e) => e.type !== 'VIEWPORT' && isCompared(e, opt));
  const m = c.match(la, lb, true);
  const off = (l: Entity[]) => l.reduce((n, e) => n + (e.type !== 'VIEWPORT' && onHiddenLayer(e, opt) ? 1 : 0), 0);
  const offA = off(allA);
  const offB = off(allB);
  const own = (l: Entity[]) => l.reduce((n, e) => n + (isChangeMark(e) && !onHiddenLayer(e, opt) ? 1 : 0), 0);
  const [ownA, ownB] = [own(allA), own(allB)];
  const fa = fingerprint(current);
  const sameLineage = (!!fa && fa === fingerprint(compare)) || (m.byHandle > 0 && m.byHandle >= 0.5 * Math.min(la.length, lb.length));
  const onlyCurrent: string[] = [];
  const onlyCompare: string[] = [];
  const renamed: [string, string][] = [];
  let common = 0;
  for (let i = 0; i < la.length; i++) {
    const j = m.pairA[i]!;
    if (j >= 0) {
      common++;
      if (la[i]!.handle !== lb[j]!.handle) renamed.push([la[i]!.handle, lb[j]!.handle]);
    } else onlyCurrent.push(la[i]!.handle);
  }
  const leftB = new Map<string, Entity>();
  for (let j = 0; j < lb.length; j++)
    if (m.pairB[j]! < 0) {
      onlyCompare.push(lb[j]!.handle);
      if (lb[j]!.handle) leftB.set(lb[j]!.handle, lb[j]!);
    }
  const modified: [string, string][] = [];
  if (sameLineage)
    for (let i = 0; i < la.length; i++) {
      if (m.pairA[i]! >= 0) continue;
      const e = la[i]!;
      const o = e.handle ? leftB.get(e.handle) : undefined;
      if (o && o.type === e.type) modified.push([e.handle, o.handle]);
    }
  return {
    onlyCurrent,
    onlyCompare,
    common,
    renamed,
    filtered: { current: allA.length - la.length - offA - ownA, compare: allB.length - lb.length - offB - ownB },
    hidden: offA + offB,
    marks: ownA + ownB,
    modified,
    sameLineage,
    byHandle: m.byHandle,
    ms: performance.now() - t0,
  };
}
