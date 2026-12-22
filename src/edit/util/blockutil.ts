/**
 * 블록 도우미(UI 없음): 속성 동기화(ATTSYNC·BATTMAN), 블록 개수(BCOUNT), 속성 값을 남기는 분해(BURST),
 * 블록 대치(BLOCKREPLACE), 블록 안 참조 관계.
 */
import type { AttribEntity, BlockDef, CadColor, CadDocument, Entity, InsertEntity, Vec3 } from '../../core/model';
import { BYBLOCK, BYLAYER, LW_BYBLOCK, LW_BYLAYER, TRANSPARENCY_BYBLOCK, mleaderBlockRefs, tableKey } from '../../core/model';
import type { EditOp } from '../session';
import { cloneEntity, isLayoutBlock } from '../session';
import { blockDisplayName } from '../extract';
import { explodeEntity } from '../geom/explode';
import type { EditResult } from '../geom/types';
import { attribHeightK, spaceAnnoFactor } from '../annoscale/attrib';
import { ScaleIndex } from '../annoscale/represent';
import { isNaturalExt, ocsToWcs } from '../geom/ocs';
import { xformText } from '../geom/xtext';
import { explodeArrayItems } from '../assocarray/explode';

/** 블록 좌표 → 도면 좌표(축척·회전만, 2D) */
export function insertTransform(def: BlockDef, ins: Pick<InsertEntity, 'insert' | 'scale' | 'rotation'>): (p: Vec3) => Vec3 {
  const c = Math.cos(ins.rotation);
  const s = Math.sin(ins.rotation);
  return (p) => {
    const x = (p.x - def.basePoint.x) * ins.scale.x;
    const y = (p.y - def.basePoint.y) * ins.scale.y;
    return { x: ins.insert.x + x * c - y * s, y: ins.insert.y + x * s + y * c, z: ins.insert.z + (p.z - def.basePoint.z) * ins.scale.z };
  };
}

/** 블록 정의의 상수가 아닌 속성 정의(그리기 순서 = 속성 순서) */
export function attdefsOf(def: BlockDef): AttribEntity[] {
  return def.entities.filter((e): e is AttribEntity => e.type === 'ATTDEF' && !((e as AttribEntity).attFlags & 2));
}

/** 블록 정의의 모든 속성 정의(상수 포함) */
export function allAttdefs(def: BlockDef): AttribEntity[] {
  return def.entities.filter((e): e is AttribEntity => e.type === 'ATTDEF');
}

export interface BuildAttribOptions {
  /** 지금 속성: 핸들을 지키는 속성은 자기 확장 사전·반응자도 지킨다(그 속성의 축척 레코드·필드) */
  old?: readonly AttribEntity[];
  /** 높이 배율(주석 속성 정의 — annoscale/attrib.ts attribHeightK). 없으면 1 */
  heightK?: (d: AttribEntity, old?: AttribEntity) => number;
}

/**
 * 축마다 축척이 다른 참조의 속성 글: 블록 안의 글과 같은 변환으로 폭 비율·높이·각도·기울기를 정한다(754차 — 전에는 높이만 Y 축척을 따라, X 2 · Y 1로
 * 넣은 블록의 속성이 늘어난 칸에서 원래 폭 그대로였다). 두 축척의 크기가 같으면 아무것도 바꾸지 않는다. 축척의 부호(거울상)는 보지 않는다
 */
export function stretchAttrib(a: AttribEntity, d: AttribEntity, scale: { x: number; y: number }, rotation: number, k = 1): void {
  const sx = Math.abs(scale.x);
  const sy = Math.abs(scale.y);
  // 정렬·맞춤(3·5)은 두 점이 크기를 정한다
  if (!(sx > 0) || !(sy > 0) || Math.abs(sx - sy) <= 1e-9 * Math.max(sx, sy) || !(d.height > 0) || d.halign === 3 || d.halign === 5) return;
  const t = xformText({ ...cloneEntity(d), extrusion: undefined }, [sx, 0, 0, sy, 0, 0], {}, { textStyles: new Map() } as unknown as CadDocument);
  a.height = t.height * k;
  a.rotation = t.rotation + rotation;
  a.widthFactor = t.widthFactor;
  a.oblique = t.oblique;
}

/** 여러 줄 속성의 글 상자: 높이는 Y 축척, 줄을 바꾸는 폭은 X 축척을 따른다(758차 — 전에는 폭이 그대로라, 2배로 넣으면 줄이 다른 자리에서 바뀌었다) */
function scaleAttribMtext(m: NonNullable<AttribEntity['mtext']>, scale: { x: number; y: number }, k: number): void {
  const sx = Math.abs(scale.x) * k;
  const sy = Math.abs(scale.y) * k;
  m.height *= sy;
  m.width *= sx;
  if (m.rectHeight) m.rectHeight *= sy;
  if (m.columns) m.columns = { ...m.columns, width: m.columns.width * sx, gutter: m.columns.gutter * sx, heights: m.columns.heights.map((v) => v * sy) };
}

/**
 * 정의의 속성 정의로 참조의 속성을 만든다.
 * values: 태그(대문자) → 값. reuse: 태그(대문자) → 지킬 핸들(동기화할 때 같은 속성은 핸들을 유지한다).
 * 같은 태그가 또 나온 속성은 nthTag 열쇠를 먼저 본다
 * 속성은 정의의 확장 사전·반응자를 갖지 않는다(119차 — 예전에는 통째로 베껴 정의의 필드·주석 축척 사전을 함께 가리켰다)
 * 속성의 삽입점·맞춤점은 참조 OCS 좌표다. 참조가 자연 +Z가 아니면(−Z·기운 평면) 속성도 참조의 돌출 방향에 두고, 여러 줄 속성의
 * MTEXT 삽입점(WCS)은 참조 OCS에서 WCS로 옮긴다(173차 — DXF 참조서상 INSERT·ATTRIB의 점은 각자 210의 OCS다. 예전에는 정의의 +Z를
 * 그대로 두어 −Z 참조의 속성이 X 거울상 자리로 갔다). 자연 +Z 참조와, 자연 +Z가 아닌 속성 정의는 전과 같다.
 */
export function buildAttribs(
  def: BlockDef,
  ins: Pick<InsertEntity, 'insert' | 'scale' | 'rotation' | 'handle' | 'extrusion'>,
  values: Map<string, string>,
  newHandle: () => string,
  reuse: Map<string, string> = new Map(),
  opt: BuildAttribOptions = {},
): AttribEntity[] {
  const tf = insertTransform(def, ins);
  const plane = isNaturalExt(ins.extrusion) ? undefined : ins.extrusion;
  const out: AttribEntity[] = [];
  const used = new Set<string>();
  const nth = nthTag();
  for (const d of attdefsOf(def)) {
    const own = nth(d.tag);
    const tag = values.has(own) || reuse.has(own) ? own : d.tag.toUpperCase();
    const a = cloneEntity(d);
    a.type = 'ATTRIB';
    const keep = reuse.get(tag);
    a.handle = keep && !used.has(keep) ? keep : newHandle();
    used.add(a.handle);
    const prev = a.handle === keep ? opt.old?.find((o) => o.handle === keep) : undefined;
    delete a.xdict;
    delete a.reactors;
    a.owner = ins.handle;
    a.insert = tf(d.insert);
    if (d.alignPoint) a.alignPoint = tf(d.alignPoint);
    const onPlane = plane && isNaturalExt(d.extrusion) ? plane : undefined;
    if (onPlane) a.extrusion = { ...onPlane };
    const k = opt.heightK?.(d, prev) ?? 1;
    a.height = d.height * Math.abs(ins.scale.y) * k;
    a.rotation = d.rotation + ins.rotation;
    stretchAttrib(a, d, ins.scale, ins.rotation, k);
    a.text = values.get(tag) ?? d.text;
    a.prompt = undefined;
    delete a.dwgRaw;
    if (a.mtext) {
      const mi = tf(a.mtext.insert);
      if (onPlane && isNaturalExt(a.mtext.extrusion)) {
        a.mtext.insert = ocsToWcs(mi, onPlane);
        a.mtext.extrusion = { ...onPlane };
      } else a.mtext.insert = mi;
      scaleAttribMtext(a.mtext, ins.scale, k);
      a.mtext.rotation += ins.rotation;
      a.mtext.direction = undefined;
      a.mtext.text = values.get(tag) ?? a.mtext.text;
      a.mtext.handle = '';
    }
    if (prev?.xdict) a.xdict = prev.xdict;
    if (prev?.reactors?.length) a.reactors = [...prev.reactors];
    out.push(a);
  }
  return out;
}

/** 태그마다 몇 번째인지로 만드는 열쇠: 처음은 대문자 태그, 같은 태그가 또 나오면 차례를 붙인다(태그에는 빈칸을 쓸 수 없다) */
function nthTag(): (tag: string) => string {
  const seen = new Map<string, number>();
  return (tag) => {
    const t = tag.toUpperCase();
    const n = (seen.get(t) ?? 0) + 1;
    seen.set(t, n);
    return n > 1 ? `${t} ${n}` : t;
  };
}

/** 참조의 속성 값(태그 대문자 → 값, 같은 태그는 처음 것) */
export function attribValues(ins: InsertEntity): Map<string, string> {
  const m = new Map<string, string>();
  for (const a of ins.attribs) {
    const t = a.tag.toUpperCase();
    if (!m.has(t)) m.set(t, a.mtext ? a.mtext.text : a.text);
  }
  return m;
}

/**
 * ATTSYNC: 정의대로 속성을 다시 만들고 값(태그로)과 핸들·자기 확장 사전은 지킨다. 바뀐 것이 없으면 null.
 * heightK: 주석 속성 정의의 높이 배율(annoscale/attrib.ts — 지킨 주석 속성은 자기 보이는 축척)
 */
export function syncedInsert(def: BlockDef, ins: InsertEntity, newHandle: () => string, heightK?: BuildAttribOptions['heightK']): InsertEntity | null {
  const reuse = new Map<string, string>();
  const values = new Map<string, string>();
  // 태그가 같은 속성이 여럿이면 차례대로 짝짓는다(758차 — 전에는 둘째부터 첫 속성의 값이 되어 적은 값을 잃었다)
  const nth = nthTag();
  for (const a of ins.attribs) {
    const t = nth(a.tag);
    values.set(t, a.mtext ? a.mtext.text : a.text);
    if (a.handle) reuse.set(t, a.handle);
  }
  const out = cloneEntity(ins);
  out.attribs = buildAttribs(def, ins, values, newHandle, reuse, { old: ins.attribs, heightK });
  delete out.dwgRaw;
  return JSON.stringify(stripRaw(out.attribs)) === JSON.stringify(stripRaw(ins.attribs)) ? null : out;
}

function stripRaw(list: AttribEntity[]): unknown[] {
  return list.map((a) => ({ ...a, dwgRaw: undefined }));
}

/** 블록 이름(대문자 키) → 그 블록을 참조하는 INSERT(어느 블록에 있는지와 함께) */
export function insertsOf(doc: CadDocument, name: string): { block: string; entity: InsertEntity }[] {
  const k = tableKey(name);
  const out: { block: string; entity: InsertEntity }[] = [];
  for (const [bk, b] of doc.blocks)
    for (const e of b.entities) if (e.type === 'INSERT' && tableKey(e.block) === k) out.push({ block: bk, entity: e });
  return out;
}

/** 블록 from 안에(중첩 포함) target 참조가 있는지. from === target이면 참 */
export function blockReaches(doc: CadDocument, from: string, target: string): boolean {
  const t = tableKey(target);
  const seen = new Set<string>();
  const walk = (k: string): boolean => {
    if (k === t) return true;
    if (seen.has(k)) return false;
    seen.add(k);
    const b = doc.blocks.get(k);
    if (!b) return false;
    for (const e of b.entities) if ((e.type === 'INSERT' || e.type === 'DIMENSION' || e.type === 'ACAD_TABLE') && e.block && walk(tableKey(e.block))) return true;
    return false;
  };
  return walk(tableKey(from));
}

/**
 * BCOUNT: 블록 이름별 참조 수. 고른 참조만 센다 — Autodesk BCOUNT 도움말 「BCOUNT does not select or count nested blocks or blocks nested in associative
 * array objects」(749차 — 전에는 블록 안의 참조도 더해 AutoCAD보다 많았고, 동적 블록·배열이 익명 이름 *U7로 나왔다). 이름 없는 블록(배열)은 뺀다.
 * 값은 { 표시 이름, 개수 }, 개수가 많은 순.
 */
export function countBlocks(doc: CadDocument, entities: readonly Entity[]): { name: string; count: number }[] {
  const counts = new Map<string, { name: string; count: number }>();
  for (const e of entities) {
    if (e.type !== 'INSERT') continue;
    const shown = blockDisplayName(doc, e);
    if (shown.startsWith('*')) continue;
    const k = tableKey(shown);
    const c = counts.get(k);
    if (c) c.count++;
    else counts.set(k, { name: doc.blocks.get(k)?.name ?? shown, count: 1 });
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ko'));
}

/** 도면층의 색·선종류·선가중치(ByLayer를 풀 때) */
function layerOf(doc: CadDocument, name: string) {
  return doc.layers.get(tableKey(name));
}

/**
 * BURST: 한 단계 분해하되 속성은 값 문자로 남기고(숨김 속성은 버림), 도면층 0과 ByBlock 특성은 참조의 특성으로 바꾼다.
 */
export function burstInsert(ins: InsertEntity, doc: CadDocument): EditResult {
  const r = explodeEntity(ins, doc);
  if (!r.add?.length) return r;
  const insLayer = layerOf(doc, ins.layer);
  // 참조가 ByLayer면 참조 도면층의 값을 쓴다(조각이 다른 도면층에 있어도 모양이 같게)
  const effColor = (): CadColor => (ins.color.aci === BYLAYER && !ins.color.rgb && insLayer ? { ...insLayer.color } : { ...ins.color });
  const effLinetype = (): string => (/^bylayer$/i.test(ins.linetype) && insLayer ? insLayer.linetype : ins.linetype);
  const effLw = (): number => (ins.lineweight === LW_BYLAYER && insLayer ? insLayer.lineweight : ins.lineweight);
  for (const e of r.add) {
    const was0 = e.layer === '0';
    if (was0) e.layer = ins.layer;
    const onInsLayer = tableKey(e.layer) === tableKey(ins.layer);
    if (e.color.aci === BYBLOCK && !e.color.rgb) e.color = onInsLayer ? { ...ins.color } : effColor();
    if (/^byblock$/i.test(e.linetype)) e.linetype = onInsLayer ? ins.linetype : effLinetype();
    if (e.lineweight === LW_BYBLOCK) e.lineweight = onInsLayer ? ins.lineweight : effLw();
    if (e.transparency === TRANSPARENCY_BYBLOCK) e.transparency = ins.transparency;
  }
  return r;
}

/** BURST 한 번에 나오는 결과들: 연관 배열은 EXPLODE(753차)처럼 항목의 익명 블록까지 풀어 원본의 사본으로(754차 — 전에는 이름 없는 블록 참조가 남았다) */
export function burstResults(ins: InsertEntity, doc: CadDocument): EditResult[] {
  return explodeArrayItems(doc, ins, burstInsert(ins, doc), (it) => burstInsert(it, doc));
}

/**
 * BLOCKREPLACE: from 블록의 모든 참조(블록 안 참조 포함)를 to 블록으로 바꾼다. 속성은 to 정의로 다시 만들고 같은 태그의 값은 지킨다.
 * 자기 참조가 되는 자리(to 안에 든 블록 정의 속의 참조)는 건너뛴다.
 */
export function replaceBlockOps(doc: CadDocument, from: string, to: string, newHandle: () => string): { ops: EditOp[]; count: number; skipped: number } {
  const toDef = doc.blocks.get(tableKey(to));
  const ops: EditOp[] = [];
  let count = 0;
  let skipped = 0;
  if (!toDef || tableKey(from) === tableKey(to)) return { ops, count, skipped };
  const idx = new ScaleIndex(doc);
  for (const { block, entity } of insertsOf(doc, from)) {
    if (!isLayoutBlock(block) && blockReaches(doc, to, block)) {
      skipped++;
      continue;
    }
    const after = cloneEntity(entity);
    after.block = toDef.name;
    delete after.dwgRaw;
    const reuse = new Map<string, string>();
    for (const a of entity.attribs) if (a.handle && !reuse.has(a.tag.toUpperCase())) reuse.set(a.tag.toUpperCase(), a.handle);
    after.attribs = buildAttribs(toDef, entity, attribValues(entity), newHandle, reuse, { old: entity.attribs, heightK: attribHeightK(doc, toDef, idx, spaceAnnoFactor(doc, block, idx)) });
    ops.push({ kind: 'modify', block, before: entity, after });
    count++;
  }
  return { ops, count, skipped };
}

/** 이름으로 블록을 가리키는 치수 스타일·헤더 변수가 있는지 */
export function blockNamedInStyles(doc: CadDocument, name: string): boolean {
  const k = tableKey(name);
  for (const d of doc.dimStyles.values()) for (const v of ['DIMBLK', 'DIMBLK1', 'DIMBLK2', 'DIMLDRBLK']) if (typeof d.vars[v] === 'string' && tableKey(d.vars[v] as string) === k) return true;
  for (const v of ['$DIMBLK', '$DIMBLK1', '$DIMBLK2', '$DIMLDRBLK']) {
    const x = doc.header.get(v);
    if (typeof x === 'string' && tableKey(x) === k) return true;
  }
  return false;
}

/**
 * 이름으로 블록을 가리키는 치수 스타일·헤더 변수나 블록 핸들로 가리키는 다중 지시선·다중 지시선 스타일이 있는지(소거 판단).
 * 555차: 핸들은 그리기와 같은 지도(`mleaderBlockRefs` — 블록 정의의 레코드 핸들, 그다음 블록 레코드 표 핸들)로 푼다 —
 * 전에는 블록 레코드 표 핸들과만 견줘, 다중 지시선이 블록 정의의 레코드 핸들로 그리는 블록을 블록 대치의 소거가 지웠다.
 */
export function blockNamedElsewhere(doc: CadDocument, name: string): boolean {
  if (blockNamedInStyles(doc, name)) return true;
  return mleaderBlockRefs(doc).has(tableKey(name));
}

/** 블록이 어디서도 참조되지 않으면 정의를 지우는 작업(소거) */
export function purgeBlockOps(doc: CadDocument, name: string): EditOp[] {
  const k = tableKey(name);
  const def = doc.blocks.get(k);
  if (!def || isLayoutBlock(k) || insertsOf(doc, name).length || blockNamedElsewhere(doc, name)) return [];
  for (const b of doc.blocks.values()) for (const e of b.entities) if ((e.type === 'DIMENSION' || e.type === 'ACAD_TABLE') && e.block && tableKey(e.block) === k) return [];
  const ops: EditOp[] = [{ kind: 'blockDef', key: k, before: def, after: null }];
  const rec = doc.blockRecords.get(k);
  if (rec) ops.push({ kind: 'blockRecord', key: k, before: rec, after: null });
  return ops;
}

/** BATTMAN: 속성 정의 목록(순서·내용)을 정의에 넣는다. 속성 정의가 있던 자리를 새 순서로 채우고 남으면 끝에 붙인다 */
export function withAttdefs(def: BlockDef, list: readonly AttribEntity[]): BlockDef {
  const out: Entity[] = [];
  let i = 0;
  for (const e of def.entities) {
    if (e.type === 'ATTDEF') {
      if (i < list.length) out.push(list[i++]!);
      continue;
    }
    out.push(e);
  }
  while (i < list.length) out.push(list[i++]!);
  return { ...def, entities: out, flags: list.length ? def.flags | 2 : def.flags & ~2 };
}

/**
 * 블록의 모든 참조를 정의(def — 아직 문서에 넣지 않은 새 정의일 수 있다)와 맞추는 작업.
 * 잠긴 도면층의 참조는 건너뛴다.
 */
export function syncAllOps(doc: CadDocument, name: string, newHandle: () => string, def: BlockDef | undefined = doc.blocks.get(tableKey(name))): { ops: EditOp[]; count: number; locked: number } {
  const ops: EditOp[] = [];
  let count = 0;
  let locked = 0;
  if (!def) return { ops, count, locked };
  const idx = new ScaleIndex(doc);
  for (const { block, entity } of insertsOf(doc, name)) {
    if (doc.layers.get(tableKey(entity.layer))?.locked) {
      locked++;
      continue;
    }
    count++;
    const after = syncedInsert(def, entity, newHandle, attribHeightK(doc, def, idx, spaceAnnoFactor(doc, block, idx)));
    if (after) ops.push({ kind: 'modify', block, before: entity, after });
  }
  return { ops, count, locked };
}
