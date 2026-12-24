/** 777차 시험: 객체들을 (dx, dy)만큼 옮기는 편집(소스의 MOVE를 쓰지 않는다) */
import type { Entity } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import type { EditOp } from '../../src/edit/session';

type V = { x: number; y: number };
export function moveOps(list: readonly Entity[], dx: number, dy: number): EditOp[] {
  return [...list].map((before) => {
    const after = { ...before } as unknown as Record<string, unknown>;
    for (const k of ['start', 'end', 'insert', 'center']) if (after[k]) after[k] = { ...(after[k] as object), x: (after[k] as V).x + dx, y: (after[k] as V).y + dy };
    if (before.type === 'LWPOLYLINE') {
      const verts = Float64Array.from(before.verts);
      for (let i = 0; i < verts.length; i += 3) [verts[i], verts[i + 1]] = [verts[i]! + dx, verts[i + 1]! + dy];
      after.verts = verts;
    }
    if (before.type === 'INSERT') after.attribs = before.attribs.map((a) => ({ ...a, insert: { ...a.insert, x: a.insert.x + dx, y: a.insert.y + dy } }));
    return { kind: 'modify', block: MODEL_SPACE, before, after: after as unknown as Entity };
  });
}
