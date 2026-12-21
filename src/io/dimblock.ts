/**
 * 731차: 그림 블록이 없는 치수(DIMENSION — 블록 이름 없이 읽었거나 도면에 없는 블록을 가리킴)의 그림 블록을 쓰기 전에 짓는다.
 * DXF 쓰기(io/dxf/writer.ts)와 DWG 쓰기(io/dwg/writer/index.ts)가 함께 쓴다.
 *
 * AutoCAD에서 치수의 그림 블록은 꼭 있어야 한다 — ezdxf 「DIMENSION」 문서: 「For AutoCAD this graphical representation is mandatory,
 * otherwise AutoCAD will not open the DXF document.」(BricsCAD만 블록 없이 스스로 그린다). 이 앱도 화면에는 그 치수를 치수 스타일대로 지어 그리는데
 * (render/build.ts dimension → edit/dim/generate.ts generateDimensionGeometry), 쓰기는 DXF가 빈 *Dn 블록(block.missing)으로, DWG가 블록 이름 빈칸(블록 핸들 0)으로
 * 써 — 같은 치수가 형식마다 달랐고 어느 쪽도 다른 프로그램에서 보이지 않았다. 이제 화면과 같은 생성기로 *Dn 블록을 짓고(없는 이름이면 그 이름으로),
 * 도면에 없는 기본 화살촉 블록과 정의점 도면층도 치수 명령(app/dimcmds.ts dimensionBlockOps)처럼 더한다.
 * 생성기가 아무것도 내지 못하면 이름을 정하고 빈 블록 정의를 둔다(전의 DXF처럼 — 734차 전에는 두 쓰기가 만들고 block.missing으로 알렸다). 원래 문서는 바꾸지 않는다.
 * 732차: 블록은 있으나 비어 있는 치수도 — 화면은 블록이 비면 생성기로 그리는데(render/build.ts dimension `b.entities.length`) 쓰기는 빈 블록 그대로 써
 * AutoCAD에서 그 치수가 보이지 않았다(ezdxf 「Tutorial for Linear Dimensions」: AutoCAD는 치수 객체만으로 치수선을 보이지 않고 그 모양이 든 익명 블록이 있어야 한다).
 * 그 치수 하나만 가리키는 익명 블록이면 그 블록을 채우고(이름·핸들 그대로), 다른 객체도 가리키거나 이름 있는·외부 참조 블록이면 새 *Dn으로 지어 그 블록은 그대로 둔다.
 * 732차: 표(ACAD_TABLE — 표 그림 블록 *Tn을 가리키는 블록 참조)도 같은 규칙 — 그림 블록이 없거나(이름 없음·없는 블록) 비어 있으면 셀 자료로 표 만들기와 같은 그림
 * (edit/table/build.ts tablePicture)을 지어 쓴다. 화면도 같은 그림으로 그린다(render/build.ts). 전에는 화면이 그리지 않고 이름 없는 표는 쓰기가 뺐다(730차 unwritable).
 * 지을 수 없으면(행·열 없음) 전처럼 둔다
 * 734차: 그림을 지을 수 없는 치수(종류 7 등 — 화면은 정의점으로 간단히 그린다, render/build.ts dimension.simple)는 빈 그림 블록으로 쓰므로(다른 프로그램에서 보이지 않는다)
 * 저장 전 확인에 묻는다(entity.dimension_unbuilt — app/saveloss.ts 「바뀜」). 전에는 줄 없이 쓰고 저장 뒤 「참고: 없는 블록을 가리키는 객체가 있어 빈 블록 정의를 만들었습니다」만
 * 적었다. 그 빈 블록 정의는 여기서 만든다(쓰기가 만들던 것과 같은 빈 블록 — 같은 일을 block.missing으로 다시 알리지 않게)
 */
import type { BlockDef, BlockRecord, CadDocument, DimensionEntity, Entity, ReadWarning, TableEntity } from '../core/model';
import { tableKey } from '../core/model';
import { defpointsLayerDef, generateDimensionGeometry } from '../edit/dim/generate';
import { tablePicture } from '../edit/table/build';

/** 그림 블록을 지어야 하는 치수·표인지(이름이 없거나, 도면에 없거나 비어 있는 블록을 가리킴 — 화면이 지어 그리는 때와 같다) */
const needsBlock = (doc: CadDocument, e: Entity): e is DimensionEntity | TableEntity =>
  (e.type === 'DIMENSION' || e.type === 'ACAD_TABLE') && !doc.blocks.get(tableKey(e.block || ''))?.entities.length;

/** 치수 그림(생성기 — 화살촉 블록·정의점 도면층과 함께) 또는 표 그림. 지을 수 없으면 null */
function picture(doc: CadDocument, e: DimensionEntity | TableEntity): { entities: Entity[]; dim?: ReturnType<typeof generateDimensionGeometry> } | null {
  try {
    if (e.type === 'ACAD_TABLE') {
      const entities = tablePicture(e, doc);
      return entities?.length ? { entities } : null;
    }
    const g = generateDimensionGeometry(doc, e);
    return g?.entities.length ? { entities: g.entities, dim: g } : null;
  } catch {
    return null;
  }
}

/** 그림을 지을 수 없어 빈 그림 블록으로 쓴 치수(734차 — 저장 전 확인 「바뀜」) */
export const DIMENSION_UNBUILT = '치수 스타일대로 다시 만들 수 없는 치수는 빈 그림 블록으로 썼습니다(화면에 정의점으로 간단히 그린 그림은 넣지 않습니다).';

export function dimBlocksForWrite(doc: CadDocument): { doc: CadDocument; warnings: ReadWarning[] } {
  let any = false;
  for (const b of doc.blocks.values())
    if (b.entities.some((e) => needsBlock(doc, e))) {
      any = true;
      break;
    }
  if (!any) return { doc, warnings: [] };
  const blocks = new Map(doc.blocks);
  const blockRecords = new Map(doc.blockRecords);
  const layers = new Map(doc.layers);
  const entityIndex = new Map(doc.entityIndex);
  const out: CadDocument = { ...doc, blocks, blockRecords, layers, entityIndex };
  // 새 *Dn·*Tn 이름: 도면의 블록·블록 레코드와 다른 객체가 가리키는 이름을 피한다. refs: 블록을 가리키는 객체 수(빈 블록을 채워도 되는지 — 732차)
  const taken = new Set<string>([...doc.blocks.keys(), ...doc.blockRecords.keys()]);
  const refs = new Map<string, number>();
  for (const b of doc.blocks.values())
    for (const e of b.entities)
      if ((e.type === 'INSERT' || e.type === 'DIMENSION' || e.type === 'ACAD_TABLE') && e.block) {
        const k = tableKey(e.block);
        taken.add(k);
        refs.set(k, (refs.get(k) ?? 0) + 1);
      }
  /** 이 쓰기에서 지은 블록 */
  const built = new Set<string>();
  const seq = { D: 0, T: 0 };
  /** 새 익명 이름 — 치수 *Dn, 표 *Tn */
  const nextName = (kind: 'D' | 'T'): string => {
    let name: string;
    do name = `*${kind}${++seq[kind]}`;
    while (taken.has(tableKey(name)));
    taken.add(tableKey(name));
    return name;
  };
  /** keep: 지은 블록으로 적는다(같은 이름을 가리키는 다음 치수는 다시 짓지 않는다) — 지을 수 없어 만든 빈 블록은 적지 않는다(다음 치수가 지을 수 있으면 채운다) */
  const addBlock = (name: string, entities: Entity[], anonymous: boolean, keep = true): void => {
    const key = tableKey(name);
    // 732차: 비어 있던 블록은 이름·핸들·플래그를 두고 내용만(치수 블록 그림은 기준점 0의 치수 좌표 — 화면도 기준점을 빼지 않는다)
    const was = blocks.get(key);
    const def: BlockDef = was ? { ...was, basePoint: { x: 0, y: 0, z: 0 }, entities } : { name, handle: '', recordHandle: '', basePoint: { x: 0, y: 0, z: 0 }, flags: anonymous ? 1 : 0, entities };
    blocks.set(key, def);
    if (keep) built.add(key);
    if (!blockRecords.has(key)) {
      const rec: BlockRecord = { name, handle: '', flags: anonymous ? 1 : 0, insertUnits: 0, explodable: true, scalable: true };
      blockRecords.set(key, rec);
    }
  };
  /** 그림을 지을 수 없어 빈 그림 블록으로 쓰는 치수 수(734차) */
  let unbuilt = 0;
  for (const [key, b] of doc.blocks) {
    if (!b.entities.some((e) => needsBlock(doc, e))) continue;
    const list = b.entities.map((e) => {
      // 같은 쓰기 안에서 먼저 지은 블록(없던 이름을 가리키는 치수 둘)은 다시 짓지 않는다
      if (!needsBlock(doc, e) || (e.block && built.has(tableKey(e.block)))) return e;
      const g = picture(doc, e);
      const table = e.type === 'ACAD_TABLE';
      if (!g && !table) unbuilt++;
      // 비어 있는 블록(732차): 이 객체 하나만 가리키는 익명 블록만 채운다 — 다른 객체도 가리키거나 이름 있는·외부 참조 블록이면 새 이름으로(그 블록은 그대로).
      // 지을 수 없으면 전처럼 그 빈 블록을 가리킨 채 둔다. 표는 지을 수 없으면 이름도 정하지 않는다(이름 없는 표는 전처럼 쓰기가 빼고 묻는다 — 730차)
      const empty = e.block ? doc.blocks.get(tableKey(e.block)) : undefined;
      if ((empty || table) && !g) return e;
      const fill = !empty || ((empty.flags & 1 || empty.name.startsWith('*')) && !(empty.flags & 4) && refs.get(tableKey(e.block)) === 1);
      const name = (fill && e.block) || nextName(table ? 'T' : 'D');
      if (g) {
        for (const ab of g.dim?.arrowBlocks ?? []) if (!blocks.has(tableKey(ab.name))) addBlock(ab.name, ab.entities, false);
        const dp = g.dim?.defpointsLayer;
        if (dp && !layers.has(tableKey(dp))) layers.set(tableKey(dp), defpointsLayerDef(doc, dp, ''));
        addBlock(name, g.entities, name.startsWith('*'));
      } else if (!blocks.has(tableKey(name))) addBlock(name, [], name.startsWith('*'), false); // 지을 수 없는 치수: 쓰기가 만들던 것과 같은 빈 블록 정의(734차 — block.missing으로 다시 알리지 않게)
      if (name === e.block) return e;
      const c: DimensionEntity | TableEntity = { ...e, block: name };
      if (c.handle) entityIndex.set(c.handle, c);
      return c;
    });
    blocks.set(key, { ...b, entities: list });
  }
  return { doc: out, warnings: unbuilt ? [{ code: 'entity.dimension_unbuilt', message: DIMENSION_UNBUILT, count: unbuilt }] : [] };
}
