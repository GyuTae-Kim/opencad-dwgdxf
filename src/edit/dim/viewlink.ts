/**
 * 배치에서 뷰포트 너머의 모형 객체를 잰 치수(공간을 넘는 연관)의 자리와 축척(770차).
 *
 * AutoCAD는 이 연관의 객체 경로를 뷰포트부터 적는다(331 뷰포트, 331 모형 객체 — 블록 참조 안이면 참조들을 거쳐). 정의점은 종이 위의 점이므로 모형
 * 객체에서 구한 스냅 점을 뷰포트의 변환(종이 = 중심 + 축척 × R(비틀기) × (모형 − 기준), viewtools/vpsync.ts)으로 옮기고, 측정값이 모형의
 * 길이로 남게 DIMLFAC 재지정을 축척에 맞춘다(Autodesk "About Setting the Scale for Dimensions": 연관 치수의 값은 뷰포트의 축척에 맞춰
 * 저절로 조정되고, 그 조정은 지금 DIMLFAC와 합쳐진다).
 *
 * 휠이나 손가락으로 뷰를 옮긴 치수는 DIMREGEN 전까지 옛 뷰의 자리에 남는다(Autodesk DIMREGEN). 그런 도면에서 다음 편집을 하면 지금 뷰로는
 * 정의점이 어느 스냅 점이었는지 알 수 없으므로, 정의점들이 스냅 점에 모두 맞는 뷰를 먼저 찾는다: 이 세션에서 손으로 옮기기 전의 뷰들(handled) →
 * 치수의 점들만으로 맞춘 뷰(fitted) → 점이 하나뿐인 치수(세로좌표)는 같은 뷰포트를 잰 다른 치수와 함께 맞춘 뷰.
 */
import type { CadDocument, ViewportEntity } from '../../core/model';
import { type Mat, applyXY, invert, mat } from '../../geom/matrix';
import { vpRef, vpScale } from '../viewtools/vpsync';
import { type P, dist, dot, sub } from './vec';

/** 종이 위의 정의점과, 그 점이 가리킬 수 있는 모형의 스냅 점들 */
export interface Pin {
  readonly p: P;
  readonly at: readonly P[];
}

export interface ViewLink {
  /** 종이 → 모형: 치수를 마지막으로 맞춘 뷰 */
  readonly back: Mat;
  /** 모형 → 종이: 편집 뒤의 뷰 */
  readonly to: Mat;
  /** back과 to의 축척(종이 / 모형) */
  readonly was: number;
  readonly now: number;
  /** 뷰가 돌아간 각 */
  readonly turn: number;
  /** 모형 → 종이: 편집 전의 뷰(치수가 휠로 어긋나 있었으면 back과 다르다) */
  readonly seat: Mat;
  /** 치수를 맞춘 뷰와 지금 뷰가 다르다 */
  readonly shifted: boolean;
  /** 위에서 본 평행 뷰: 모형 객체의 점이 종이의 어디인지 셈할 수 있다 */
  readonly flat: boolean;
}

/** 축척 k, 비틀기 a로 모형 점 m을 종이 점 p에 놓는 변환 */
function placed(k: number, a: number, m: P, p: P): Mat {
  const c = k * Math.cos(a);
  const s = k * Math.sin(a);
  return mat(c, -s, 0, p.x - c * m.x + s * m.y, s, c, 0, p.y - s * m.x - c * m.y, 0, 0, k, 0);
}

/** 뷰포트의 모형 → 종이. 뷰 높이가 없으면 null */
export function viewMat(v: ViewportEntity): Mat | null {
  const k = vpScale(v);
  return k > 0 && Number.isFinite(k) ? placed(k, v.twistAngle || 0, vpRef(v), v.center) : null;
}

const perspective = (v: ViewportEntity): boolean => (v.flags & 1) !== 0;
const direction = (v: ViewportEntity) => v.viewDirection ?? { x: 0, y: 0, z: 1 };

/** 위에서 본 평행 뷰인지. 이 앱은 다른 뷰도 평면도로 그리므로 종이 위 자리를 맞출 수 없다 */
export function planView(v: ViewportEntity): boolean {
  const d = direction(v);
  return !perspective(v) && d.z > 0 && Math.hypot(d.x, d.y) <= 1e-9 * d.z;
}

/** 두 뷰의 차이가 종이 위의 이동 · 회전 · 축척뿐인지(뷰 방향이나 대상이 바뀐 입체 뷰는 그림이 달라진다) */
function samePicture(a: ViewportEntity, b: ViewportEntity): boolean {
  if (planView(a) && planView(b)) return true;
  const [d, e] = [direction(a), direction(b)];
  const same = (p: { x: number; y: number; z?: number }, q: { x: number; y: number; z?: number }) => p.x === q.x && p.y === q.y && (p.z ?? 0) === (q.z ?? 0);
  if (perspective(a) !== perspective(b) || !same(d, e) || !same(a.viewTarget, b.viewTarget)) return false;
  return !perspective(a) || (same(a.viewCenter, b.viewCenter) && Math.abs(vpScale(a) / vpScale(b) - 1) < 1e-9 && a.twistAngle === b.twistAngle);
}

/** 두 변환이 틀의 구석을 다른 자리에 놓는지 */
function apart(back: Mat, to: Mat, v: ViewportEntity, tol: number): boolean {
  for (const [sx, sy] of [[-1, -1], [1, 1], [-1, 1]] as const) {
    const p = { x: v.center.x + (sx * v.width) / 2, y: v.center.y + (sy * v.height) / 2 };
    const m = applyXY(back, p.x, p.y);
    if (dist(applyXY(to, m.x, m.y), p) > tol) return true;
  }
  return false;
}

/** 편집이 뷰포트의 그림을 종이 위에서 옮겼는지(도면층이나 틀의 크기만 바뀐 것은 아니다) */
export function viewShifted(was: ViewportEntity, now: ViewportEntity): boolean {
  if (was === now) return false;
  const [a, b] = [viewMat(was), viewMat(now)];
  const back = a && invert(a);
  if (!back || !b) return !!a !== !!b;
  return !samePicture(was, now) || apart(back, b, was, 1e-9 * Math.max(was.height, was.width, 1));
}

/** 정의점이 모두 제 스냅 점 가운데 하나에 놓이는지 */
const fits = (m: Mat, pins: readonly Pin[], tol: number): boolean =>
  pins.every(({ p, at }) => at.some((q) => dist(applyXY(m, q.x, q.y), p) <= tol));

/** 도면마다 손으로 옮기기 전의 뷰들(뷰포트 핸들 → 새것부터). 명령 취소 뒤에 남아도 정의점이 맞는지 보고 쓰므로 해가 없다 */
const handled = new WeakMap<CadDocument, Map<string, ViewportEntity[]>>();

/** 휠이나 손가락으로 옮기기 전의 뷰를 적어 둔다 */
export function noteHandView(doc: CadDocument, was: ViewportEntity): void {
  const m = handled.get(doc) ?? new Map<string, ViewportEntity[]>();
  handled.set(doc, m);
  m.set(was.handle, [was, ...(m.get(was.handle) ?? [])].slice(0, 100));
}

/** 이보다 스냅 점이 많은 정의점은 짝을 찾지 않는다(점마다 다른 점을 모두 맞춰 본다) */
const MANY = 64;

/**
 * 정의점이 스냅 점에 맞지 않는 치수(휠로 뷰를 옮긴 뒤 DIMREGEN을 하지 않음)를 적은 때의 뷰: 비틀기는 그대로 두고, 치수의 DIMLFAC가 말하는 축척(known)
 * → 지금 축척 → 두 점의 거리로 구한 축척의 차례로 정의점이 모두 맞는 것. 없으면(다른 프로그램에서 형상만 고친 도면) null
 */
function fitted(view: Mat, k: number, twist: number, pins: readonly Pin[], known: number | null, tol: number): { m: Mat; k: number } | null {
  if (!pins.length || pins.some((x) => x.at.length > MANY)) return null;
  const [first, ...rest] = pins;
  const tryScale = (s: number): { m: Mat; k: number } | null => {
    let best: Mat | null = null;
    let near = Infinity;
    for (const q of first!.at) {
      const d = dist(applyXY(view, q.x, q.y), first!.p);
      if (d >= near) continue;
      const m = placed(s, twist, q, first!.p);
      if (fits(m, rest, tol)) [best, near] = [m, d];
    }
    return best && { m: best, k: s };
  };
  for (const s of known ? [known, k] : [k]) {
    const r = tryScale(s);
    if (r) return r;
  }
  const other = rest.find((x) => dist(x.p, first!.p) > tol);
  if (!other) return null;
  const [c, s] = [Math.cos(twist), Math.sin(twist)];
  const dp = sub(other.p, first!.p);
  const tried = new Set<number>();
  for (const a of first!.at)
    for (const b of other.at) {
      const w = sub(b, a);
      const d = { x: c * w.x - s * w.y, y: s * w.x + c * w.y };
      const f = dot(dp, d) / dot(d, d);
      if (!(f > 0) || !Number.isFinite(f) || Math.hypot(dp.x - f * d.x, dp.y - f * d.y) > tol || tried.has(f)) continue;
      tried.add(f);
      const m = placed(f, twist, a, first!.p);
      if (fits(m, pins, tol)) return { m, k: f };
    }
  return null;
}

/**
 * 편집 앞뒤의 뷰포트와 치수의 정의점으로 만든 연결. known = 치수의 DIMLFAC 재지정이 말하는 축척(없으면 null), peers = 같은 뷰포트 너머를 잰 다른
 * 치수들의 정의점. 뷰의 방향이 바뀌었거나 뷰 높이가 없으면 null(치수를 그대로 둔다)
 */
export function viewLink(doc: CadDocument, was: ViewportEntity, now: ViewportEntity, pinsOf: (back: Mat) => readonly Pin[], known: number | null, peers?: (back: Mat) => Iterable<readonly Pin[]>): ViewLink | null {
  const [a, to] = [viewMat(was), viewMat(now)];
  let back = a && invert(a);
  if (!a || !back || !to || !samePicture(was, now)) return null;
  let k = vpScale(was);
  const flat = planView(now);
  if (flat && planView(was)) {
    const tol = 1e-4 * Math.max(was.height, was.width);
    const pins = pinsOf(back).filter((x) => x.at.length);
    if (!fits(a, pins, tol)) {
      let old: { m: Mat; k: number } | null = null;
      for (const v of handled.get(doc)?.get(was.handle) ?? []) {
        const m = viewMat(v);
        if (!m || !fits(m, pins, tol)) continue;
        old = { m, k: vpScale(v) };
        break;
      }
      if (!old && pins.length === 1 && pins[0]!.at.length > 1)
        for (const l of peers?.(back) ?? []) {
          old = fitted(a, k, was.twistAngle || 0, [...pins, ...l.filter((x) => x.at.length)], known, tol);
          if (old) break;
        }
      old ??= fitted(a, k, was.twistAngle || 0, pins, known, tol);
      const inv = old && invert(old.m);
      if (old && inv) [back, k] = [inv, old.k];
    }
  }
  const scale = vpScale(now);
  return { back, to, seat: a, was: k, now: scale, turn: (now.twistAngle || 0) - (was.twistAngle || 0), shifted: apart(back, to, was, 1e-9 * Math.max(was.height, was.width, 1)), flat };
}
