/**
 * 평면 치수(PLANDIM — 802차)가 도면에 넣은 치수의 표지와, 그 뒤 사람이 고쳤는지 보는 셈. 확장 자료에 어느 줄의 것인지, 어느 평면의 것인지, 넣을 때의 모습을 적는다: 저장하고 다시 열어도 알아본다.
 *  - 벽을 고치면 이은 치수가 따라 움직인다. 이은 점이 벽의 그 자리에 그대로 있으면 사람이 고친 것이 아니다
 *  - 글 · 스타일 · 도면층 · 치수선의 자리 · 글의 자리를 바꿨거나, 잰 점을 벽이 아닌 데로 옮겼으면 사람이 고친 것이다. 그런 치수는 다시 맞출 때 건드리지 않는다
 *  - 굽은 벽의 반지름과 호의 길이도 같다(808차). 벽의 반지름이 바뀌면 줄은 벽에서 그만큼 떨어진 채 따라간다
 */
import type { CadDocument, DimensionEntity, Entity, Vec2, XData } from '../../core/model';
import { assocKeys, dimAssocOf, resolveRef } from '../dim/assoc';

export const PLAN_APP = 'OPENCAD_PLANDIM';
export const isPlanMark = (e: Entity | undefined): boolean => !!e?.xdata?.some((x) => x.app === PLAN_APP);

export interface PlanMark {
  /** 줄의 이름: top:open, room:x */
  slot: string;
  /** 줄의 자리를 정한 설정 */
  gaps: string;
  /** 고른 네모(도면 좌표) */
  rect: [number, number, number, number];
}

/** 치수선이 놓인 높이: 재는 방향에 직각인 자리 */
const level = (d: DimensionEntity, p: Vec2): number => -p.x * Math.sin(d.rotation) + p.y * Math.cos(d.rotation);
/** 사람이 바꾸는 것들의 지문. 주석 축척(40)은 도면이 정한다 */
function lookOf(d: DimensionEntity): string {
  const more = Object.entries(d.overrides ?? {}).filter(([k]) => k !== '40').sort(([a], [b]) => Number(a) - Number(b));
  return JSON.stringify([d.text, d.dimStyle, d.layer, d.dimType & 128, +d.rotation.toFixed(6), +d.obliqueAngle.toFixed(6), +d.textRotation.toFixed(6), d.color ?? 0, d.flipArrow1 ?? 0, d.flipArrow2 ?? 0, more]);
}
/** 반지름이나 호의 길이인지 */
const curved = (d: DimensionEntity): boolean => d.subtype === 'ARC_DIMENSION' || (!d.subtype && (d.dimType & 7) === 4);
const spotsOf = (d: DimensionEntity): number[] => [d.defPoint2.x, d.defPoint2.y, d.defPoint3.x, d.defPoint3.y, level(d, d.defPoint), d.textMid.x, d.textMid.y, ...(curved(d) ? [d.defPoint.x, d.defPoint.y, d.defPoint4.x, d.defPoint4.y] : [])];

export function planMark(d: DimensionEntity, m: PlanMark): XData {
  // 확장 자료의 글 하나는 255자까지다
  const look = printOf(lookOf(d));
  return { app: PLAN_APP, items: [...[m.slot, m.gaps, look].map((value) => ({ code: 1000, value })), ...[...m.rect, ...spotsOf(d)].map((value) => ({ code: 1040, value }))] };
}
function printOf(s: string): string {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.codePointAt(0)!, 16777619) >>> 0;
  return `${s.length}-${h.toString(36)}`;
}

/** 치수의 표지와, 넣은 뒤 사람이 고쳤는지, 벽을 따라가 달라진 것. 우리 것이 아니면 null */
export interface ReadMark extends PlanMark {
  hand: boolean;
  /** size 잰 길이가 달라졌다, move 길이는 같고 자리만 옮겼다 */
  went: 'size' | 'move' | null;
}
export function readPlanMark(doc: CadDocument, d: DimensionEntity): ReadMark | null {
  const x = d.xdata?.find((q) => q.app === PLAN_APP);
  if (!x) return null;
  const words = x.items.filter((i) => i.code === 1000).map((i) => String(i.value));
  const nums = x.items.flatMap((i) => (i.code === 1040 && typeof i.value === 'number' ? [i.value] : []));
  if (words.length < 3 || nums.length < 11) return null;
  const [slot, gaps, look] = words as [string, string, string];
  const was = nums.slice(4);
  const own = { slot, gaps, rect: nums.slice(0, 4) as PlanMark['rect'] };
  if (curved(d)) {
    // 807차에 넣은 것에는 가운데가 적혀 있지 않고 벽에 이어져 있지도 않다
    const r = was.length >= 11 ? wentRound(doc, d, was) : { hand: moved(doc, d, was), went: null };
    return { ...own, ...r, hand: r.hand || look !== printOf(lookOf(d)) };
  }
  const long = (ax: number, ay: number, bx: number, by: number): number => Math.abs((bx - ax) * Math.cos(d.rotation) + (by - ay) * Math.sin(d.rotation));
  const [now, then] = [long(d.defPoint2.x, d.defPoint2.y, d.defPoint3.x, d.defPoint3.y), long(was[0]!, was[1]!, was[2]!, was[3]!)];
  const tol = 1e-6 * Math.max(1, now, then) + 1e-11 * Math.max(Math.abs(was[0]!), Math.abs(was[1]!));
  return { ...own, hand: look !== printOf(lookOf(d)) || moved(doc, d, was), went: Math.abs(now - then) > tol ? 'size' : Math.hypot(d.defPoint2.x - was[0]!, d.defPoint2.y - was[1]!) > tol ? 'move' : null };
}

/** 굽은 벽의 치수: 재는 점은 벽의 그 자리에, 줄은 벽에서 그만큼 떨어져, 글은 제자리나 벽이 간 만큼 */
function wentRound(doc: CadDocument, d: DimensionEntity, was: readonly number[]): Pick<ReadMark, 'hand' | 'went'> {
  const at = (i: number): Vec2 => ({ x: was[i]!, y: was[i + 1]! });
  const then = { defPoint2: at(0), defPoint3: at(2), defPoint: at(7), defPoint4: at(9) };
  const arc = d.subtype === 'ARC_DIMENSION';
  const far = (p: Vec2, q: Vec2): number => Math.hypot(p.x - q.x, p.y - q.y);
  /** 가운데, 벽 위의 점, 줄 위의 점 */
  const of = (p: Record<keyof typeof then, Vec2>): [Vec2, Vec2, Vec2] => (arc ? [p.defPoint4, p.defPoint2, p.defPoint] : [p.defPoint, p.defPoint4, p.defPoint4]);
  const [[c0, p0, l0], [c1, p1, l1]] = [of(then), of(d)];
  const tol = 1e-6 * Math.max(1, far(c0, p0)) + 1e-11 * Math.max(Math.abs(p0.x), Math.abs(p0.y));
  const refs = dimAssocOf(doc, d)?.data.refs;
  const now = (h: string): Entity | undefined => doc.entityIndex.get(h);
  let went = false;
  const loose = assocKeys(d).some((k, i) => {
    const p = d[k!];
    if (far(p, then[k!]) <= tol) return false;
    went = true;
    const r = refs?.[i];
    const q = r && resolveRef({ doc, get: now, before: now }, r, p);
    return !q || far(q, p) > Math.max(tol, 1e-6);
  });
  const off = (c: Vec2, p: Vec2, l: Vec2): number => far(l, c) - far(p, c);
  const text = { x: d.textMid.x - was[5]!, y: d.textMid.y - was[6]! };
  const placed = !(d.dimType & 128) || [{ x: 0, y: 0 }, { x: c1.x - c0.x, y: c1.y - c0.y }].some((m) => far(text, m) <= tol);
  return { hand: loose || !placed || Math.abs(off(c0, p0, l0) - off(c1, p1, l1)) > tol, went: !went ? null : Math.abs(d.measurement - (arc ? sweep(then.defPoint2, then.defPoint3, c0) : far(c0, p0))) > tol ? 'size' : 'move' };
}
/** 반시계로 잰 호의 길이 */
const sweep = (a: Vec2, b: Vec2, c: Vec2): number => ((t) => (t < 0 ? t + 2 * Math.PI : t))(Math.atan2(b.y - c.y, b.x - c.x) - Math.atan2(a.y - c.y, a.x - c.x)) * Math.hypot(a.x - c.x, a.y - c.y);

function moved(doc: CadDocument, d: DimensionEntity, was: readonly number[]): boolean {
  const [ax, ay, bx, by, line, tx, ty] = was as [number, number, number, number, number, number, number];
  const tol = 1e-6 * Math.max(1, Math.abs(ax - bx) + Math.abs(ay - by)) + 1e-11 * Math.max(Math.abs(ax), Math.abs(ay));
  const at = level(d, d.defPoint);
  const first = { x: bx, y: by };
  // 벽을 따라 통째로 움직였으면 치수선도 그만큼 간다
  const kept = Math.abs(at - line) <= tol || Math.abs(at - level(d, d.defPoint3) - (line - level(d, first))) <= tol;
  if (!kept) return true;
  if (d.dimType & 128) {
    const by2 = { x: d.defPoint3.x - bx, y: d.defPoint3.y - by };
    const [dx, dy] = [d.textMid.x - tx, d.textMid.y - ty];
    if (Math.hypot(dx, dy) > tol && Math.hypot(dx - by2.x, dy - by2.y) > tol) return true;
  }
  const off = (p: Vec2, x: number, y: number): boolean => Math.hypot(p.x - x, p.y - y) > tol;
  const away = [off(d.defPoint2, ax, ay), off(d.defPoint3, bx, by)];
  if (!away.some(Boolean)) return false;
  const own = dimAssocOf(doc, d);
  const now = (h: string): Entity | undefined => doc.entityIndex.get(h);
  const keys = assocKeys(d);
  return away.some((far, i) => {
    if (!far) return false;
    const r = own?.data.refs[i];
    const p = d[keys[i]!];
    const q = r && resolveRef({ doc, get: now, before: now }, r, p);
    return !q || Math.hypot(q.x - p.x, q.y - p.y) > Math.max(tol, 1e-6);
  });
}
