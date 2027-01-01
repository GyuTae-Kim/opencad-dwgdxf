/**
 * 동적 블록의 그림이 블록 안에서 돌거나 뒤집혔는지(825차 — 카메라의 보는 쪽). 돌림 · 뒤집기 · 정렬 매개변수로 돌린 블록은 삽입한 각이 그대로라, 그 각만 보면 90° 다른 쪽을 본다고 읽는다
 * 정의와 지금 표현에서 짝이 되는 객체(같은 ETag 색인, 없으면 같은 차례)의 방향이 하나라도 다르거나, 견줄 짝이 없으면 참이다. 늘이기처럼 방향이 그대로인 것은 거짓이다
 */
import { lwPoints } from '../../core/lwpoly';
import type { CadDocument, Entity, InsertEntity } from '../../core/model';
import { tableKey } from '../../core/model';
import { blockIndices } from './definition';
import { definitionKeyOfInsert } from './reference';

/** 방향을 말하는 벡터들. 동그라미와 점에는 없다 */
function waysOf(e: Entity): { x: number; y: number }[] {
  const by = (a: number, k = 1): { x: number; y: number }[] => [{ x: Math.cos(a), y: Math.sin(a) }, { x: -k * Math.sin(a), y: k * Math.cos(a) }];
  if (e.type === 'LINE') return [{ x: e.end.x - e.start.x, y: e.end.y - e.start.y }];
  if (e.type === 'LWPOLYLINE') return lwPoints(e).slice(0, 4).flatMap((p, i, l) => (i ? [{ x: p.x - l[i - 1]!.x, y: p.y - l[i - 1]!.y }] : []));
  if (e.type === 'ARC') return [...by(e.startAngle), ...by(e.endAngle)];
  if (e.type === 'INSERT') return by(e.rotation, Math.sign(e.scale.x * e.scale.y) || 1).map((v) => (e.scale.x < 0 ? { x: -v.x, y: -v.y } : v));
  return [];
}
export function turnedInside(doc: CadDocument, ins: InsertEntity): boolean {
  const key = definitionKeyOfInsert(doc, ins);
  if (!key || key === tableKey(ins.block)) return false;
  const [base, now] = [doc.blocks.get(key), doc.blocks.get(tableKey(ins.block))];
  if (!base || !now) return true;
  const [own, index] = [blockIndices(base), blockIndices(now)];
  const by = new Map(base.entities.map((e, k) => [own[k]!, e]));
  let [pairs, telling] = [0, 0];
  for (const [n, e] of now.entities.entries()) {
    const ways = waysOf(e);
    if (ways.length) telling++;
    const was = by.get(index[n]!);
    if (!was || was.type !== e.type) continue;
    const old = waysOf(was);
    for (const [k, v] of ways.entries()) {
      const u = old[k];
      if (!u) return true;
      const size = Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y);
      if (size > 0 && (Math.abs(u.x * v.y - u.y * v.x) > 2e-3 * size || u.x * v.x + u.y * v.y < 0)) return true;
      pairs++;
    }
  }
  return telling > 0 && !pairs;
}
