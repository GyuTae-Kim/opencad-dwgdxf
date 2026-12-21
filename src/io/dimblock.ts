/**
 * 731차: 그림 블록이 없는 치수(DIMENSION — 블록 이름 없이 읽었거나 도면에 없는 블록을 가리킴)의 그림 블록을 쓰기 전에 짓는다.
 * DXF 쓰기(io/dxf/writer.ts)와 DWG 쓰기(io/dwg/writer/index.ts)가 함께 쓴다.
 *
 * AutoCAD에서 치수의 그림 블록은 꼭 있어야 한다 — ezdxf 「DIMENSION」 문서: 「For AutoCAD this graphical representation is mandatory,
 * otherwise AutoCAD will not open the DXF document.」(BricsCAD만 블록 없이 스스로 그린다). 이 앱도 화면에는 그 치수를 치수 스타일대로 지어 그리는데
 * (render/build.ts dimension → edit/dim/generate.ts generateDimensionGeometry), 쓰기는 DXF가 빈 *Dn 블록(block.missing)으로, DWG가 블록 이름 빈칸(블록 핸들 0)으로
 * 써 — 같은 치수가 형식마다 달랐고 어느 쪽도 다른 프로그램에서 보이지 않았다. 이제 화면과 같은 생성기로 *Dn 블록을 짓고(없는 이름이면 그 이름으로),
 * 도면에 없는 기본 화살촉 블록과 정의점 도면층도 치수 명령(app/dimcmds.ts dimensionBlockOps)처럼 더한다.
 * 생성기가 아무것도 내지 못하면 이름만 정해 둔다(두 쓰기가 전의 DXF처럼 빈 블록 정의를 만들고 block.missing으로 알린다). 원래 문서는 바꾸지 않는다
 */
import type { BlockDef, BlockRecord, CadDocument, DimensionEntity, Entity } from '../core/model';
import { tableKey } from '../core/model';
import { defpointsLayerDef, generateDimensionGeometry } from '../edit/dim/generate';

/** 그림 블록을 지어야 하는 치수인지(이름이 없거나 도면에 없는 블록을 가리킴) */
const needsBlock = (doc: CadDocument, e: Entity): e is DimensionEntity => e.type === 'DIMENSION' && (!e.block || !doc.blocks.has(tableKey(e.block)));

export function dimBlocksForWrite(doc: CadDocument): CadDocument {
  let any = false;
  for (const b of doc.blocks.values())
    if (b.entities.some((e) => needsBlock(doc, e))) {
      any = true;
      break;
    }
  if (!any) return doc;
  const blocks = new Map(doc.blocks);
  const blockRecords = new Map(doc.blockRecords);
  const layers = new Map(doc.layers);
  const entityIndex = new Map(doc.entityIndex);
  const out: CadDocument = { ...doc, blocks, blockRecords, layers, entityIndex };
  // 새 *Dn 이름: 도면의 블록·블록 레코드와 다른 객체가 가리키는 이름을 피한다
  const taken = new Set<string>([...doc.blocks.keys(), ...doc.blockRecords.keys()]);
  for (const b of doc.blocks.values()) for (const e of b.entities) if ((e.type === 'INSERT' || e.type === 'DIMENSION' || e.type === 'ACAD_TABLE') && e.block) taken.add(tableKey(e.block));
  let n = 0;
  const nextName = (): string => {
    let name: string;
    do name = `*D${++n}`;
    while (taken.has(tableKey(name)));
    taken.add(tableKey(name));
    return name;
  };
  const addBlock = (name: string, entities: Entity[], anonymous: boolean): void => {
    const key = tableKey(name);
    const def: BlockDef = { name, handle: '', recordHandle: '', basePoint: { x: 0, y: 0, z: 0 }, flags: anonymous ? 1 : 0, entities };
    blocks.set(key, def);
    if (!blockRecords.has(key)) {
      const rec: BlockRecord = { name, handle: '', flags: anonymous ? 1 : 0, insertUnits: 0, explodable: true, scalable: true };
      blockRecords.set(key, rec);
    }
  };
  for (const [key, b] of doc.blocks) {
    if (!b.entities.some((e) => needsBlock(doc, e))) continue;
    const list = b.entities.map((e) => {
      // 같은 쓰기 안에서 먼저 지은 블록(없던 이름을 가리키는 치수 둘)은 다시 짓지 않는다
      if (!needsBlock(doc, e) || (e.block && blocks.has(tableKey(e.block)))) return e;
      let g: ReturnType<typeof generateDimensionGeometry> | null = null;
      try {
        g = generateDimensionGeometry(doc, e);
      } catch {
        g = null;
      }
      const name = e.block || nextName();
      if (g?.entities.length) {
        for (const ab of g.arrowBlocks) if (!blocks.has(tableKey(ab.name))) addBlock(ab.name, ab.entities, false);
        if (g.defpointsLayer && !layers.has(tableKey(g.defpointsLayer))) layers.set(tableKey(g.defpointsLayer), defpointsLayerDef(doc, g.defpointsLayer, ''));
        addBlock(name, g.entities, name.startsWith('*'));
      }
      if (name === e.block) return e;
      const c: DimensionEntity = { ...e, block: name };
      if (c.handle) entityIndex.set(c.handle, c);
      return c;
    });
    blocks.set(key, { ...b, entities: list });
  }
  return out;
}
