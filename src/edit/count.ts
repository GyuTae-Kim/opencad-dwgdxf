/**
 * 블록 개수(COUNT): 공간의 블록 참조를 블록 이름(동적 블록은 정의 이름)별로 묶는다. 블록 안에 든 참조와 배열의 항목도 센다(749차 — Autodesk 2022 새 기능
 * 「The count list includes blocks that are nested within other blocks」. 전에는 맨 위 참조만 세어 배열로 놓은 블록이 0개였다).
 * 외부 참조와 그 안·익명 블록(*D·*X·배열의 *U)은 이름으로 세지 않는다. 꺼지거나 동결된 도면층의 참조는 부르는 쪽이 뺀다(`isShown`).
 */
import { minsertCells } from '../core/limits';
import type { CadDocument, Entity, InsertEntity } from '../core/model';
import { tableKey } from '../core/model';
import { blockDisplayName } from './extract';
import { nestedBlocks } from './nested';

export interface CountRow {
  name: string;
  /** 이 블록이거나 이 블록이 안에 든 맨 위 참조 객체(객체마다 한 번) */
  handles: string[];
  /** 개수: 다중 삽입(MINSERT)은 배열 칸마다 하나 */
  count: number;
}

export function countRows(doc: CadDocument, entities: readonly Entity[]): CountRow[] {
  // 같은 블록의 맨 위 참조를 먼저 모은다(안에 든 블록은 정의마다 한 번만 셈한다)
  const tops = new Map<string, { ref: InsertEntity; handles: string[]; cells: number }>();
  for (const e of entities) {
    if (e.type !== 'INSERT') continue;
    const k = tableKey(e.block);
    const t = tops.get(k) ?? { ref: e, handles: [], cells: 0 };
    t.handles.push(e.handle);
    // 다중 삽입은 칸을 펼치지 않고 행 × 열로 센다(칸마다 핸들을 쌓으면 큰 다중 삽입 100개로 1억 개가 된다)
    t.cells += minsertCells(e);
    tops.set(k, t);
  }
  /** 이 이름으로 셀 참조인지(아니면 null) */
  const nameOf = (r: InsertEntity): string | null => {
    const def = doc.blocks.get(tableKey(r.block));
    if (def && def.flags & 4) return null;
    const name = blockDisplayName(doc, r);
    return name.startsWith('*') ? null : name;
  };
  // 블록 → 그 안에 든 블록 이름마다의 개수(안쪽 블록부터)
  const inner = new Map<string, Map<string, number>>();
  const names = new Map<string, string>();
  for (const b of nestedBlocks(doc, [...tops.values()].map((t) => t.ref)).reverse()) {
    const m = new Map<string, number>();
    for (const r of b.refs) {
      const cells = minsertCells(r);
      const name = nameOf(r);
      if (name) {
        const k = tableKey(name);
        if (!names.has(k)) names.set(k, name);
        m.set(k, (m.get(k) ?? 0) + cells);
      }
      for (const [k, n] of inner.get(tableKey(r.block)) ?? []) m.set(k, (m.get(k) ?? 0) + n * cells);
    }
    inner.set(b.key, m);
  }
  const rows = new Map<string, CountRow>();
  const add = (k: string, name: string, t: { handles: string[] }, count: number) => {
    const row = rows.get(k) ?? { name, handles: [], count: 0 };
    for (const h of t.handles) row.handles.push(h);
    row.count += count;
    rows.set(k, row);
  };
  for (const [key, t] of tops) {
    const name = nameOf(t.ref);
    if (name) add(tableKey(name), name, t, t.cells);
    for (const [k, n] of inner.get(key) ?? []) add(k, names.get(k)!, t, n * t.cells);
  }
  return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name, 'ko'));
}
