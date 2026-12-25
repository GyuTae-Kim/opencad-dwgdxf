/**
 * 치수 그림(익명 *D 블록)을 다시 만드는 편집 작업. 치수 명령 · 편집(app/dimcmds.ts · modify.ts)과 여러 도면을 한꺼번에 바꾸는 워커(edit/batch/apply.ts)가 함께 쓴다
 * (790차에 app/dimcmds.ts에서 옮겼다 — 화면 없이도 부르게)
 */
import type { BlockDef, BlockRecord, CadDocument, DimensionEntity } from '../../core/model';
import { tableKey } from '../../core/model';
import type { EditOp, EditSession } from '../session';
import { defpointsLayerDef, generateDimensionGeometry, nextDimBlockName } from './index';

/** 치수가 든 문서와 새 핸들을 주는 편집 세션 */
export interface DimOwner {
  doc: CadDocument;
  session: Pick<EditSession, 'newHandle'>;
}

/**
 * 한 편집 안의 치수 블록 표(dimensionBlockOps의 extraNames마다 하나). 작업을 확정하기 전까지 문서는 그대로이므로
 * 치수마다 문서를 훑지 않는다. 훑으면 치수 2만 개를 옮길 때 치수 수 × 객체 수가 되어 화면이 멈춘다
 */
interface DimBlockIndex {
  /** 블록 열쇠 → 그 블록을 쓰는 치수 수와 그중 한 핸들 */
  users: Map<string, { n: number; handle: string }> | null;
  /** 다음에 줄 *D 번호(0이면 아직 문서를 보지 않았다) */
  nextD: number;
}
const dimBlockIndexes = new WeakMap<Set<string>, DimBlockIndex>();

/** 블록 이름이 이 치수 하나만 쓰는 익명 블록인지 */
function ownBlock(doc: CadDocument, dim: DimensionEntity, ix: DimBlockIndex): boolean {
  if (!/^\*D/i.test(dim.block)) return false;
  if (!ix.users) {
    ix.users = new Map();
    for (const b of doc.blocks.values()) {
      for (const e of b.entities) {
        if (e.type !== 'DIMENSION') continue;
        const key = tableKey(e.block);
        const u = ix.users.get(key);
        if (u) u.n++;
        else ix.users.set(key, { n: 1, handle: e.handle });
      }
    }
  }
  const u = ix.users.get(tableKey(dim.block));
  return !u || (u.n === 1 && u.handle === dim.handle);
}

/**
 * 정의점 도면층(생성기의 `defpointsLayer` — 정의점 POINT가 놓임)이 도면에 없으면 만드는 작업(꼴은 edit/dim/generate.ts `defpointsLayerDef` — 색 7·Continuous·플롯 안 함).
 * 같은 편집 안에서는 extraNames(`layer:<키>`)로 한 번만 만든다 — 치수 명령과 분해(609차 — 블록 없는 치수를 분해한 정의점)가 같이 쓴다
 */
export function defpointsLayerOps(st: DimOwner, name: string, extraNames: Set<string>): EditOp[] {
  const dl = tableKey(name);
  if (!name || st.doc.layers.has(dl) || extraNames.has(`layer:${dl}`)) return [];
  extraNames.add(`layer:${dl}`);
  return [{ kind: 'layer', key: dl, before: null, after: defpointsLayerDef(st.doc, name, st.session.newHandle()) }];
}

/**
 * 치수 객체의 그림을 (다시) 만들어 블록 작업과 함께 돌려준다.
 * reuse가 참이면 이 치수만 쓰는 블록을 그대로 바꾸고, 아니면 새 *D 블록을 만든다(fresh를 주면 그 이름 — 같은 편집이 넣으려던 블록 자리를 물려받는다).
 * 치수 객체의 block·textMid·measurement는 여기서 채운다(객체 자체를 넣는 작업은 부르는 쪽이 만든다).
 */
export function dimensionBlockOps(st: DimOwner, dim: DimensionEntity, reuse: boolean, extraNames: Set<string> = new Set(), fresh?: string): EditOp[] {
  const doc = st.doc;
  const s = st.session;
  const g = generateDimensionGeometry(doc, dim);
  dim.textMid = g.textMid;
  dim.measurement = g.measurement;
  const ops: EditOp[] = [];
  // 기본 화살촉 블록, 정의점 도면층
  for (const ab of g.arrowBlocks) {
    const key = tableKey(ab.name);
    if (doc.blocks.has(key) || extraNames.has(key)) continue;
    extraNames.add(key);
    const rec: BlockRecord = { name: ab.name, handle: s.newHandle(), flags: 0, insertUnits: 0, explodable: true, scalable: true };
    for (const e of ab.entities) {
      e.handle = s.newHandle();
      e.owner = rec.handle;
    }
    ops.push({ kind: 'blockRecord', key, before: null, after: rec }, { kind: 'blockDef', key, before: null, after: { name: ab.name, handle: s.newHandle(), recordHandle: rec.handle, basePoint: { x: 0, y: 0, z: 0 }, flags: 0, entities: ab.entities, endHandle: s.newHandle() } });
  }
  ops.push(...defpointsLayerOps(st, g.defpointsLayer, extraNames));
  // 치수 블록
  let ix = dimBlockIndexes.get(extraNames);
  if (!ix) dimBlockIndexes.set(extraNames, (ix = { users: null, nextD: 0 }));
  const before = reuse && dim.block && ownBlock(doc, dim, ix) ? doc.blocks.get(tableKey(dim.block)) : undefined;
  let name = before?.name ?? fresh ?? '';
  if (!name) {
    let n = ix.nextD || Number(nextDimBlockName(doc).slice(2));
    while (extraNames.has(tableKey(`*D${n}`))) n++;
    ix.nextD = n + 1;
    name = `*D${n}`;
    extraNames.add(tableKey(name));
  }
  const key = tableKey(name);
  let recordHandle = before?.recordHandle ?? doc.blockRecords.get(key)?.handle;
  if (!recordHandle) {
    recordHandle = s.newHandle();
    ops.push({ kind: 'blockRecord', key, before: null, after: { name, handle: recordHandle, flags: 1, insertUnits: 0, explodable: true, scalable: true } });
  }
  // 이 치수의 블록을 다시 만들면 같은 자리·같은 종류 객체는 옛 핸들을 물려받는다(86차). 전에는 연관 치수 1만 개를 옮길 때마다
  // 블록 객체 9만 개가 새 핸들을 받아 핸들 색인에서 9만 개를 빼고 9만 개를 넣었고, 핸들 씨앗($HANDSEED)도 9만씩 늘었다
  const old = before?.entities;
  g.entities.forEach((e, i) => {
    const o = old?.[i];
    e.handle = o && o.type === e.type && o.handle ? o.handle : s.newHandle();
    e.owner = recordHandle;
  });
  const def: BlockDef = { name, handle: before?.handle ?? s.newHandle(), recordHandle, basePoint: { x: 0, y: 0, z: 0 }, flags: 1, entities: g.entities, endHandle: before?.endHandle ?? s.newHandle() };
  ops.push({ kind: 'blockDef', key, before: before ?? null, after: def });
  dim.block = name;
  return ops;
}
