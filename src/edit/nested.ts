/**
 * 블록 안의 객체 세기(749차): 고른 참조에서 닿는 블록 정의를 바깥에서 안쪽 차례로 늘어놓고, 정의마다 몇 번 쓰였는지 센다.
 * 참조를 펼치지 않으므로 겹겹이 든 블록도 정의 수만큼만 훑는다. 외부 참조 안은 보지 않고, 서로를 품는(망가진) 블록은 센 적이 없는 것으로 둔다.
 */
import type { BlockDef, CadDocument, Entity, InsertEntity } from '../core/model';
import { tableKey } from '../core/model';
import { type Mat, multiply, rotationZ, scaling, translation, withOcs } from '../geom/matrix';

/** 꺼지거나 동결된 도면층에 있거나 숨긴 객체가 아닌지. inner: 블록 안의 객체 — 도면층 0은 바깥 참조의 도면층을 따른다 */
export function isShown(doc: CadDocument, e: Entity, inner = false): boolean {
  if (e.invisible) return false;
  const k = tableKey(e.layer);
  if (inner && k === '0') return true;
  const L = doc.layers.get(k);
  return !(L && (L.off || L.frozen));
}

export interface NestedBlock {
  key: string;
  /** 정의 안에서 보이는 객체(속성 정의 제외) */
  entities: Entity[];
  /** 그 가운데 블록 참조 */
  refs: InsertEntity[];
}

/** 참조들에서 닿는 블록 정의 — 품는 쪽이 늘 먼저다 */
export function nestedBlocks(doc: CadDocument, tops: Iterable<InsertEntity>): NestedBlock[] {
  const found = new Map<string, NestedBlock>();
  const parents = new Map<string, number>();
  const open = (block: string, from: NestedBlock | null): void => {
    const key = tableKey(block);
    if (from) parents.set(key, (parents.get(key) ?? 0) + 1);
    const def = doc.blocks.get(key);
    // 4 외부 참조, 16 외부 참조에 딸린 블록
    if (found.has(key) || !def || def.flags & 20) return;
    const entities = def.entities.filter((e) => e.type !== 'ATTDEF' && isShown(doc, e, true));
    found.set(key, { key, entities, refs: entities.filter((e): e is InsertEntity => e.type === 'INSERT') });
  };
  for (const t of tops) open(t.block, null);
  // Map은 도는 동안 넣은 것도 이어서 돈다
  for (const b of found.values()) for (const r of b.refs) open(r.block, b);
  const order = [...found.values()].filter((b) => !parents.get(b.key));
  for (const b of order)
    for (const r of b.refs) {
      const key = tableKey(r.block);
      const left = parents.get(key)! - 1;
      parents.set(key, left);
      const next = found.get(key);
      if (!left && next) order.push(next);
    }
  return order;
}

/** 객체와 그 객체가 도면에 나오는 횟수. 맨 위 객체는 1, 블록 안의 객체는 그 블록이 놓인 수(다중 삽입도 참조 하나로) */
export function withNested(doc: CadDocument, entities: readonly Entity[]): { e: Entity; n: number }[] {
  const out = entities.map((e) => ({ e, n: 1 }));
  const times = new Map<string, number>();
  const add = (r: InsertEntity, n: number) => times.set(tableKey(r.block), (times.get(tableKey(r.block)) ?? 0) + n);
  const tops = entities.filter((e): e is InsertEntity => e.type === 'INSERT');
  for (const t of tops) add(t, 1);
  for (const b of nestedBlocks(doc, tops)) {
    const n = times.get(b.key) ?? 0;
    for (const e of b.entities) out.push({ e, n });
    for (const r of b.refs) add(r, n);
  }
  return out;
}

/** 변환 m으로 놓은 자리에서 블록 참조의 안쪽 좌표를 놓는 변환 */
export function placeOf(e: InsertEntity, b: BlockDef, m: Mat): Mat {
  const local = multiply(translation(e.insert.x, e.insert.y, e.insert.z), multiply(rotationZ(e.rotation), scaling(e.scale.x || 1, e.scale.y || 1, e.scale.z || 1)));
  return multiply(withOcs(m, e.extrusion), multiply(local, translation(-b.basePoint.x, -b.basePoint.y, -b.basePoint.z)));
}

/** 다중 삽입의 칸마다 그 자리에 놓인 참조. 앞의 것이 첫 칸이다 */
export function* cellsOf(e: InsertEntity): Generator<{ e: InsertEntity; i: number; j: number }> {
  const [cols, rows] = [Math.max(1, e.columnCount || 1), Math.max(1, e.rowCount || 1)];
  const [c, s] = [Math.cos(e.rotation), Math.sin(e.rotation)];
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      const [x, y] = [i * e.columnSpacing, j * e.rowSpacing];
      yield { i, j, e: i || j ? { ...e, insert: { x: e.insert.x + x * c - y * s, y: e.insert.y + x * s + y * c, z: e.insert.z } } : e };
    }
}
