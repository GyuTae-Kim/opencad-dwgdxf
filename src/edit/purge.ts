/**
 * PURGE가 지울 수 있는 것: 표 항목(도면층 · 선종류 · 문자 · 치수 스타일)과 블록, 이름 있는 객체(다중 지시선 · 테이블 · 다중선 스타일, 그룹), 등록된 응용프로그램.
 * 보낼 묶음 만들기(edit/batch/pack.ts — 795차)는 남는 것이 없을 때까지 되풀이한다.
 *
 * - 스타일: 루트 사전의 ACAD_MLEADERSTYLE·ACAD_TABLESTYLE·ACAD_MLINESTYLE 항목 중 어떤 객체(블록 안 포함)도, 현재 스타일 머리말도 쓰지 않는 것.
 *   Standard는 지우지 않는다(AutoCAD와 같다).
 * - 그룹: 남은 객체가 하나도 없는 그룹.
 * - 등록된 응용프로그램: 어떤 객체·표 항목·사전 객체의 확장 데이터도 쓰지 않는 것. ACAD는 지우지 않는다.
 */
import type { CadDocument, DictionaryObject, Entity, GroupObject, MLeaderStyleObject, MLineStyleObject, XData } from '../core/model';
import { mleaderBlockRefs, normalizeHandle, recordBlockMap, tableKey } from '../core/model';
import { pushAll } from '../core/arrays';
import { definitionKeyOfInsert } from './dynblock/reference';
import { type EditOp, applyOps, isLayoutBlock } from './session';
import { tableTextStyleRefs } from './table/entity';
import { listTableStyles } from './table/style';
import { namedDictionary } from './layertools/clone';
import { readDictVar } from './annoscale/vars';
import { lwCount, lwPoint, lwPoints } from '../core/lwpoly';

export type NamedKind = 'mleaderStyles' | 'tableStyles' | 'mlineStyles' | 'groups';

export interface NamedItem {
  kind: NamedKind;
  name: string;
  handle: string;
  /** 항목을 담은 사전 핸들 */
  dict: string;
}

/** 종류, 사전 이름, 현재 스타일 머리말 변수, 현재 스타일 사전 변수(AcDbVariableDictionary의 DICTIONARYVAR — AutoCAD는 여기에 둔다) */
const DICTS: [NamedKind, string, string, string][] = [
  ['mleaderStyles', 'ACAD_MLEADERSTYLE', '$CMLEADERSTYLE', 'CMLEADERSTYLE'],
  ['tableStyles', 'ACAD_TABLESTYLE', '$CTABLESTYLE', 'CTABLESTYLE'],
  ['mlineStyles', 'ACAD_MLINESTYLE', '$CMLSTYLE', ''],
  ['groups', 'ACAD_GROUP', '', ''],
];

function walkEntities(doc: CadDocument, f: (e: Entity) => void): void {
  for (const b of doc.blocks.values())
    for (const e of b.entities) {
      f(e);
      if (e.type === 'INSERT') for (const a of e.attribs) f(a);
    }
}

export type TableKind = 'layers' | 'linetypes' | 'textStyles' | 'dimStyles' | 'blocks';

/** 쓰이지 않는 표 항목과 블록의 열쇠들 */
export function purgeableTables(d: CadDocument): Record<TableKind, string[]> {
  const usedLayers = new Set<string>(['0', 'DEFPOINTS', tableKey(String(d.header.get('$CLAYER') ?? '0'))]);
  const usedLt = new Set<string>(['BYLAYER', 'BYBLOCK', 'CONTINUOUS', tableKey(String(d.header.get('$CELTYPE') ?? 'BYLAYER'))]);
  const usedTs = new Set<string>(['STANDARD', tableKey(String(d.header.get('$TEXTSTYLE') ?? 'STANDARD'))]);
  const usedDs = new Set<string>(['STANDARD', tableKey(String(d.header.get('$DIMSTYLE') ?? 'STANDARD'))]);
  const usedBlocks = new Set<string>();
  const byHandle = (t: ReadonlyMap<string, { handle: string }>): Map<string, string> => new Map([...t].map(([k, r]) => [normalizeHandle(r.handle), k]));
  const [styleAt, ltAt] = [byHandle(d.textStyles), byHandle(d.linetypes)];
  const blockAt = recordBlockMap(d);
  const style = (h: string | undefined): void => void (h && usedTs.add(styleAt.get(normalizeHandle(h)) ?? ''));
  const linetype = (h: string | undefined): void => void (h && usedLt.add(ltAt.get(normalizeHandle(h)) ?? ''));
  /** 치수 변수의 값들: 이름이나 핸들로 문자 스타일 · 화살촉 블록 · 선종류를 가리킨다 */
  const vars = (list: Iterable<unknown>): void => {
    for (const v of list) {
      if (typeof v !== 'string' || !v) continue;
      const k = tableKey(v);
      if (d.textStyles.has(k)) usedTs.add(k);
      if (d.blocks.has(k)) usedBlocks.add(k);
      if (d.linetypes.has(k)) usedLt.add(k);
      style(v);
      linetype(v);
      const b = blockAt.get(normalizeHandle(v));
      if (b) usedBlocks.add(tableKey(b.name));
    }
  };
  const visit = (e: Entity): void => {
    const a = e as Entity & Record<string, unknown>;
    usedLayers.add(tableKey(e.layer));
    usedLt.add(tableKey(e.linetype));
    if (typeof a.style === 'string') usedTs.add(tableKey(a.style));
    if (e.type === 'INSERT') {
      usedBlocks.add(tableKey(e.block));
      // 값을 바꾼 동적 블록은 이름 없는 블록을 부르고, 원래 정의는 다시 바꿀 때 쓴다(795차 — 전에는 지워 더는 바꿀 수 없었다)
      const source = e.block.startsWith('*') ? definitionKeyOfInsert(d, e) : null;
      if (source) usedBlocks.add(source);
      for (const at of e.attribs) visit(at);
    }
    // 지시선과 공차도 치수 스타일로 그린다(795차 — 전에는 치수만 보아, 지시선만 쓰는 스타일을 지웠다)
    if (e.type === 'DIMENSION' || e.type === 'LEADER' || e.type === 'TOLERANCE') {
      usedDs.add(tableKey(e.dimStyle));
      if (e.overrides) vars(Object.values(e.overrides));
    }
    if (e.type === 'DIMENSION' && e.block) usedBlocks.add(tableKey(e.block));
    if (e.type === 'MULTILEADER') {
      style(e.textStyleHandle);
      style(e.context?.text?.styleHandle);
      linetype(e.leaderLineTypeHandle);
    }
    if (e.type === 'ACAD_TABLE' || e.type === 'MULTILEADER') {
      const b = (a.block as string | undefined) ?? (a.blockName as string | undefined);
      if (b) usedBlocks.add(tableKey(b));
    }
    // 33차: 표 셀의 문자 스타일 재지정(확장 자료)과 AutoCAD 표 원본 태그의 문자 스타일(7) — 문자가 빈 셀은 표 그림에 문자 객체가 없어도 쓰인다
    for (const n of tableTextStyleRefs(e)) usedTs.add(tableKey(n));
  };
  for (const b of d.blocks.values()) for (const e of b.entities) visit(e);
  // 555차: 다중 지시선(내용·화살촉 블록 핸들)과 다중 지시선 스타일이 가리키는 블록 — 그리기와 같은 지도로 푼다.
  // 위 MULTILEADER 갈래는 다중 지시선에 없는 이름 필드만 봐, 다중 지시선이 그리는 블록을 어떤 핸들이든 소거했다
  for (const k of mleaderBlockRefs(d)) usedBlocks.add(k);
  // 795차: 다중 지시선 스타일의 문자 스타일과 다중선 스타일의 선종류
  for (const o of d.objects.values()) {
    if (o.type === 'MLEADERSTYLE') style((o as MLeaderStyleObject).textStyleHandle);
    else if (o.type === 'MLINESTYLE') for (const x of (o as MLineStyleObject).elements ?? []) usedLt.add(tableKey(x.linetype));
  }
  for (const l of d.layers.values()) usedLt.add(tableKey(l.linetype));
  for (const ds of d.dimStyles.values()) {
    vars(Object.values(ds as unknown as Record<string, unknown>).filter((v) => v !== ds.handle && v !== ds.name));
    vars(Object.values(ds.vars ?? {}));
  }
  // 새 치수가 쓸 값(머리말의 치수 변수)
  vars([...d.header].flatMap(([k, v]) => (/^\$DIM(?:BLK[12]?|LDRBLK|TXSTY|LTYPE|LTEX[12])$/.test(k) ? [v] : [])));
  // 자식 치수 스타일(부모$0~$7: 각도·지름·반지름 등 치수 종류별 값)은 부모가 쓰이면 쓰인다 — 이 앱도 새 치수에 자식 값을 쓴다.
  // 자식이 쓰이면 부모도 남긴다
  for (const k of d.dimStyles.keys()) {
    const m = /^(.*)\$[0-7]$/.exec(k);
    if (!m) continue;
    if (usedDs.has(m[1]!)) usedDs.add(k);
    else if (usedDs.has(k)) usedDs.add(m[1]!);
  }
  // 문자 무늬가 있는 선종류가 쓰는 문자 스타일
  for (const lt of d.linetypes.values()) for (const el of lt.elements ?? []) if (el.styleHandle) for (const ts of d.textStyles.values()) if (ts.handle === el.styleHandle) usedTs.add(tableKey(ts.name));
  // 33차: 테이블 스타일의 셀 스타일(제목·머리글·데이터)이 쓰는 문자 스타일(치수 스타일의 문자 스타일처럼 쓰이는 것으로 센다)
  for (const s of listTableStyles(d)) for (const k of ['title', 'header', 'data'] as const) if (s.style.cells[k].textStyle) usedTs.add(tableKey(s.style.cells[k].textStyle));
  // 쓰이지 않는 블록 안의 객체가 쓰는 블록·도면층은 아직 쓰이는 것으로 본다(한 번 더 PURGE하면 지워진다)
  const blocks = [...d.blocks.entries()]
    .filter(([k, b]) => !isLayoutBlock(k) && !b.name.startsWith('*') && !(b.flags & 4) && !b.name.includes('|') && !usedBlocks.has(k))
    .map(([k]) => k);
  return {
    layers: [...d.layers.keys()].filter((k) => !usedLayers.has(k) && !k.includes('|')),
    linetypes: [...d.linetypes.keys()].filter((k) => !usedLt.has(k) && !k.includes('|')),
    textStyles: [...d.textStyles.entries()].filter(([k, s]) => !usedTs.has(k) && s.name !== '' && !(s.flags & 1) && !k.includes('|')).map(([k]) => k),
    dimStyles: [...d.dimStyles.keys()].filter((k) => !usedDs.has(k) && !k.includes('|')),
    blocks,
  };
}

/** 표 항목과 블록 지우기 */
export function purgeTableOps(doc: CadDocument, found: Partial<Record<TableKind, readonly string[]>>): EditOp[] {
  const ops: EditOp[] = [];
  for (const k of found.blocks ?? []) {
    ops.push({ kind: 'blockDef', key: k, before: doc.blocks.get(k)!, after: null });
    const rec = doc.blockRecords.get(k);
    if (rec) ops.push({ kind: 'blockRecord', key: k, before: rec, after: null });
  }
  for (const k of found.layers ?? []) ops.push({ kind: 'layer', key: k, before: doc.layers.get(k)!, after: null });
  for (const k of found.linetypes ?? []) ops.push({ kind: 'linetype', key: k, before: doc.linetypes.get(k)!, after: null });
  for (const k of found.textStyles ?? []) ops.push({ kind: 'textStyle', key: k, before: doc.textStyles.get(k)!, after: null });
  for (const k of found.dimStyles ?? []) ops.push({ kind: 'dimStyle', key: k, before: doc.dimStyles.get(k)!, after: null });
  return ops;
}

/** 지운 것들의 이름 */
export type Purged = Partial<Record<TableKind | NamedKind | 'regApps', string[]>>;

/**
 * 쓰지 않는 것이 남지 않을 때까지 지운다. 도형(0 길이 형상 · 빈 문자)은 그대로 둔다. doc을 바로 고친다.
 * 일의 양: 한 번에 모든 객체를 한 번 본다. 쓰지 않는 블록 안의 블록만큼 되풀이한다
 */
export function purgeAll(doc: CadDocument): Purged {
  const gone: Purged = {};
  const note = (kind: keyof Purged, names: readonly string[]): void => {
    if (names.length) pushAll((gone[kind] ??= []), names);
  };
  for (;;) {
    const found = purgeableTables(doc);
    const named = purgeableNamed(doc);
    const list = Object.values(named).flat();
    const apps = purgeableRegApps(doc);
    const ops = [...purgeTableOps(doc, found), ...purgeNamedOps(doc, list), ...purgeRegAppOps(doc, apps)];
    if (!ops.length) return gone;
    for (const k of ['layers', 'linetypes', 'textStyles', 'dimStyles', 'blocks'] as const) note(k, found[k].map((x) => (doc[k] as ReadonlyMap<string, { name: string }>).get(x)!.name));
    for (const it of list) note(it.kind, [it.name]);
    note('regApps', apps.map((k) => doc.appIds.get(k)!.name));
    applyOps(doc, ops);
  }
}

/** 지울 수 있는 다중 지시선·테이블·다중선 스타일과 빈 그룹 */
export function purgeableNamed(doc: CadDocument): Record<NamedKind, NamedItem[]> {
  const usedH = new Set<string>();
  const usedMline = new Set<string>();
  const H = (h: string | undefined) => (h ? normalizeHandle(h) : '');
  walkEntities(doc, (e) => {
    const a = e as Entity & { styleHandle?: string; tableStyle?: string; styleName?: string };
    if (e.type === 'MULTILEADER' && a.styleHandle) usedH.add(H(a.styleHandle));
    if (e.type === 'ACAD_TABLE' && a.tableStyle) usedH.add(H(a.tableStyle));
    if (e.type === 'MLINE') {
      if (a.styleHandle) usedH.add(H(a.styleHandle));
      if (a.styleName) usedMline.add(tableKey(a.styleName));
    }
  });
  const out: Record<NamedKind, NamedItem[]> = { mleaderStyles: [], tableStyles: [], mlineStyles: [], groups: [] };
  for (const [kind, dictName, header, dictVar] of DICTS) {
    const d = namedDictionary(doc, dictName);
    if (!d) continue;
    const cur = new Set<string>();
    if (header) cur.add(tableKey(String(doc.header.get(header) ?? 'Standard')));
    const dv = dictVar ? readDictVar(doc, dictVar) : undefined;
    if (dv) cur.add(tableKey(dv));
    for (const [name, h0] of d.entries) {
      const h = H(h0);
      const o = doc.objects.get(h);
      if (!o) continue;
      if (kind === 'groups') {
        const g = o as GroupObject;
        if (g.type === 'GROUP' && !(g.entities ?? []).some((x) => doc.entityIndex.has(normalizeHandle(x)))) out.groups.push({ kind, name, handle: h, dict: d.handle });
        continue;
      }
      const k = tableKey(name);
      if (k === 'STANDARD' || cur.has(k) || usedH.has(h)) continue;
      if (kind === 'mlineStyles' && usedMline.has(k)) continue;
      out[kind].push({ kind, name, handle: h, dict: d.handle });
    }
  }
  return out;
}

/**
 * 이름 있는 객체 지우기: 객체와 그 사전 항목, 그리고 그 객체의 확장 사전과 그 사전이 소유한 객체(소유자 없는 객체로 남지 않게 —
 * Mechanical - Metric의 테이블 스타일 확장 사전 134A·1348)
 */
export function purgeNamedOps(doc: CadDocument, items: readonly NamedItem[]): EditOp[] {
  const ops: EditOp[] = [];
  const byDict = new Map<string, NamedItem[]>();
  const gone = new Set<string>();
  const drop = (h: string, depth: number) => {
    const o = doc.objects.get(h);
    if (!o || gone.has(h)) return;
    gone.add(h);
    ops.push({ kind: 'object', key: h, before: o, after: null });
    if (depth > 8) return;
    if (o.xdict) {
      const x = normalizeHandle(o.xdict);
      if (normalizeHandle(doc.objects.get(x)?.owner ?? '') === h) drop(x, depth + 1);
    }
    // 사전이 소유한 항목(그 객체의 소유자가 이 사전일 때만)
    const entries = (o as DictionaryObject).type === 'DICTIONARY' ? (o as DictionaryObject).entries : undefined;
    if (entries)
      for (const eh of entries.values()) {
        const k = normalizeHandle(eh);
        if (normalizeHandle(doc.objects.get(k)?.owner ?? '') === h) drop(k, depth + 1);
      }
  };
  for (const it of items) {
    const o = doc.objects.get(it.handle);
    if (!o) continue;
    drop(it.handle, 0);
    const list = byDict.get(it.dict) ?? [];
    list.push(it);
    byDict.set(it.dict, list);
  }
  for (const [dh, list] of byDict) {
    const d = doc.objects.get(dh) as DictionaryObject | undefined;
    if (!d?.entries) continue;
    const entries = new Map(d.entries);
    for (const it of list) entries.delete(it.name);
    ops.push({ kind: 'object', key: dh, before: d, after: { ...d, entries } });
  }
  return ops;
}

/** 쓰지 않는 등록된 응용프로그램(appIds 열쇠) */
export function purgeableRegApps(doc: CadDocument): string[] {
  const used = new Set<string>(['ACAD']);
  const take = (xs: readonly XData[] | undefined) => {
    for (const x of xs ?? []) used.add(tableKey(x.app));
  };
  walkEntities(doc, (e) => take(e.xdata));
  for (const o of doc.objects.values()) take(o.xdata);
  for (const m of [doc.layers, doc.linetypes, doc.textStyles, doc.dimStyles, doc.views, doc.ucs, doc.blockRecords] as Map<string, { xdata?: XData[] }>[]) for (const r of m.values()) take(r.xdata);
  for (const v of doc.vports) take((v as { xdata?: XData[] }).xdata);
  // 도면층 투명도·설명은 저장할 때 AcCmTransparency·AcAecLayerStandard 확장 데이터가 된다
  for (const l of doc.layers.values()) {
    if (l.transparency !== 255 && l.transparency >= 0) used.add('ACCMTRANSPARENCY');
    if (l.description) used.add('ACAECLAYERSTANDARD');
  }
  return [...doc.appIds.keys()].filter((k) => !used.has(k));
}

export function purgeRegAppOps(doc: CadDocument, keys: readonly string[]): EditOp[] {
  const ops: EditOp[] = [];
  for (const k of keys) {
    const r = doc.appIds.get(k);
    if (r) ops.push({ kind: 'appId', key: k, before: r, after: null });
  }
  return ops;
}

/** 길이가 0인 형상인가(선·호·원·폴리선) */
export function zeroLength(e: Entity): boolean {
  const near = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-10;
  switch (e.type) {
    case 'LINE':
      return near(e.start, e.end);
    case 'CIRCLE':
      return e.radius < 1e-10;
    case 'ARC':
      return e.radius < 1e-10 || Math.abs(e.endAngle - e.startAngle) < 1e-12;
    case 'LWPOLYLINE':
      return lwCount(e) > 0 && lwPoints(e).every((v) => near(v, lwPoint(e, 0)));
    default:
      return false;
  }
}

/** 빈 문자 객체인가(공백만 있는 문자·여러 줄 문자) */
export function emptyText(e: Entity): boolean {
  if (e.type === 'TEXT') return !e.text.trim();
  if (e.type === 'MTEXT') return !e.text.replace(/\\P|\\~|\{|\}/g, '').trim();
  return false;
}

/**
 * 0 길이 형상·빈 문자 객체 지우기(잠긴 도면층 제외). 모형·배치 공간만 — AutoCAD처럼 블록 정의(동적 블록·*D·*T 포함) 안은 건드리지 않는다
 * (동적 블록의 매개변수가 가리키는 0 길이 선을 지우면 원본 그대로 쓰는 동적 블록 객체에 끊긴 참조가 남는다)
 */
export function removeWhereOps(doc: CadDocument, test: (e: Entity) => boolean): EditOp[] {
  const ops: EditOp[] = [];
  for (const [bk, b] of doc.blocks) {
    if (!isLayoutBlock(bk)) continue;
    b.entities.forEach((e, i) => {
      if (test(e) && !doc.layers.get(tableKey(e.layer))?.locked) ops.push({ kind: 'remove', block: bk, entity: e, index: i });
    });
  }
  return ops.reverse();
}
