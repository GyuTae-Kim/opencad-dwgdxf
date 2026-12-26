/**
 * 배치를 만들고 베끼고 지우는 작업(UI 없음). LAYOUT 명령(app/layoutcmds.ts)과 배치 한꺼번에 만들기(LAYOUTSET — 801차, make.ts)가 함께 쓴다(801차에 LAYOUT에서 나눔)
 */
import type { BlockDef, BlockRecord, CadDocument, DictionaryObject, Entity, Layout, LayoutObject, PlotSettings } from '../../core/model';
import { normalizeHandle, tableKey } from '../../core/model';
import { paperInfo } from '../../app/paperinfo';
import { relinkClip } from '../geom/vpframe';
import { type EditOp, type EditSession, cloneEntity } from '../session';
import { noteCarry } from '../util/carry';
import { noteLeaderCopy, relinkLeaderCopies } from '../util/leadercopy';
import { relinkClonedColumns } from '../util/mtextcols';

export interface LayoutHost {
  readonly doc: CadDocument;
  readonly session: Pick<EditSession, 'newHandle'>;
}

/** 사전 항목을 더하거나 뺀 사본 */
export function dictWith(d: DictionaryObject, name: string, handle: string | null, oldName?: string): DictionaryObject {
  const entries = new Map(d.entries);
  if (oldName !== undefined) entries.delete(oldName);
  if (handle) entries.set(name, handle);
  else entries.delete(name);
  return { ...d, entries };
}

export function layoutDict(doc: CadDocument): DictionaryObject | null {
  for (const o of doc.objects.values()) if ((o.type === 'DICTIONARY' || o.type === 'ACDBDICTIONARYWDFLT') && [...(o as DictionaryObject).entries.values()].some((h) => doc.objects.get(h)?.type === 'LAYOUT')) return o as DictionaryObject;
  return null;
}

function nextPaperBlock(doc: CadDocument): string {
  if (!doc.blocks.has('*PAPER_SPACE')) return '*Paper_Space';
  let n = 0;
  while (doc.blocks.has(`*PAPER_SPACE${n}`)) n++;
  return `*Paper_Space${n}`;
}

/** 다른 배치에 넣을 사본들. to = 원본 핸들 → 사본 핸들 */
export function cloneForLayout(entities: readonly Entity[], owner: string, newHandle: () => string): { list: Entity[]; to: Map<string, string> } {
  const to = new Map<string, string>();
  const list = entities.map((e) => {
    const c = cloneEntity(e);
    // 지시선 주석·여러 단 MTEXT·딸린 것(자르기 등)은 블록 만들기처럼 사본끼리 잇고 새로 준다(764차)
    noteLeaderCopy(c);
    noteCarry(c, e);
    c.handle = newHandle();
    if (e.handle) to.set(normalizeHandle(e.handle), c.handle);
    c.owner = owner;
    delete c.xdict;
    delete c.reactors;
    delete (c as { dwgRaw?: unknown }).dwgRaw;
    // 이미지 반응자는 이미지마다 하나다(159차)
    if (c.type === 'IMAGE' || c.type === 'WIPEOUT') delete c.imageDefReactor;
    if (c.type === 'INSERT')
      for (const a of c.attribs) {
        a.handle = newHandle();
        a.owner = c.handle;
        delete a.xdict;
        delete a.reactors;
        delete (a as { dwgRaw?: unknown }).dwgRaw;
      }
    return c;
  });
  relinkClonedColumns(list, entities.map((e) => e.handle));
  relinkLeaderCopies(list);
  // 다각형 뷰포트는 복사한 배치의 경계를 따른다(755차 — 전에는 원본 배치의 경계를 가리켜, 그것을 옮기거나 지우면 이 배치의 뷰포트도 바뀌었다)
  for (const c of list) if (c.type === 'VIEWPORT') relinkClip(c, (h) => to.get(h));
  return { list, to };
}

/** 배치를 만드는 작업들. fill = 그 배치의 객체들(owner는 proto.blockRecord). like를 주면 한계와 UCS를 그 배치의 것으로 */
export function newLayoutOps({ doc, session }: LayoutHost, name: string, plot: PlotSettings, fill: (proto: Layout) => { entities: Entity[]; viewport?: string }, like?: Layout): { ops: EditOp[]; layout: Layout } {
  const blockName = nextPaperBlock(doc);
  const key = tableKey(blockName);
  const recordHandle = session.newHandle();
  const layoutHandle = session.newHandle();
  const tabOrder = Math.max(0, ...doc.layouts.map((l) => l.tabOrder)) + 1;
  const base = { name, handle: layoutHandle, tabOrder, blockRecord: recordHandle, blockName, plot };
  let proto: Layout;
  if (like) {
    const { viewport: _, ...rest } = structuredClone(like);
    proto = { ...rest, ...base };
  } else {
    proto = { ...base, flags: 0, limitsMin: { x: 0, y: 0 }, limitsMax: { x: 0, y: 0 }, insertionBase: { x: 0, y: 0, z: 0 }, extMin: { x: 0, y: 0, z: 0 }, extMax: { x: 0, y: 0, z: 0 }, elevation: 0, ucsOrigin: { x: 0, y: 0, z: 0 }, ucsXAxis: { x: 1, y: 0, z: 0 }, ucsYAxis: { x: 0, y: 1, z: 0 } };
    const pi = paperInfo(proto, null);
    proto.limitsMin = { x: pi.minX, y: pi.minY };
    proto.limitsMax = { x: pi.maxX, y: pi.maxY };
  }
  const { entities, viewport } = fill(proto);
  if (viewport) proto.viewport = viewport;
  const record: BlockRecord = { name: blockName, handle: recordHandle, flags: 0, layout: layoutHandle, insertUnits: 0, explodable: true, scalable: true };
  const def: BlockDef = { name: blockName, handle: session.newHandle(), recordHandle, basePoint: { x: 0, y: 0, z: 0 }, flags: 0, entities, endHandle: session.newHandle() };
  const dict = layoutDict(doc);
  const lo: LayoutObject = { type: 'LAYOUT', handle: layoutHandle, owner: dict?.handle, reactors: dict ? [dict.handle] : undefined, layout: proto };
  const ops: EditOp[] = [
    { kind: 'blockRecord', key, before: null, after: record },
    { kind: 'blockDef', key, before: null, after: def },
    { kind: 'object', key: layoutHandle, before: null, after: lo },
    { kind: 'layout', key, before: null, after: proto },
  ];
  if (dict) ops.push({ kind: 'object', key: dict.handle, before: dict, after: dictWith(dict, name, layoutHandle) });
  return { ops, layout: proto };
}

/** 배치를 지우는 작업들 */
export function dropLayoutOps(doc: CadDocument, l: Layout): EditOp[] {
  const key = tableKey(l.blockName);
  const ops: EditOp[] = [{ kind: 'layout', key, before: l, after: null }];
  const obj = doc.objects.get(l.handle);
  if (obj) ops.push({ kind: 'object', key: l.handle, before: obj, after: null });
  const dict = layoutDict(doc);
  if (dict) ops.push({ kind: 'object', key: dict.handle, before: dict, after: dictWith(dict, l.name, null) });
  const blk = doc.blocks.get(key);
  if (blk) ops.push({ kind: 'blockDef', key, before: blk, after: null });
  const rec = doc.blockRecords.get(key);
  if (rec) ops.push({ kind: 'blockRecord', key, before: rec, after: null });
  return ops;
}
