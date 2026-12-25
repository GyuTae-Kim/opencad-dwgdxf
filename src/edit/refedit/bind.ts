/**
 * 외부 참조 결합(BIND, UI 없음): 외부 참조 블록을 참조 도면의 모형 공간 객체를 담은 보통 블록으로 바꾸는 작업.
 * 이름 있는 객체는 `XREF$0$이름`으로 들어오고(도면층 상태는 호스트의 `XREF|도면층` 재지정), 호스트의 외부 참조 의존 기호
 * (`XREF|이름`)는 지운다. -XREF 결합(B)과 전송(ETRANSMIT)의 "외부 참조를 결합으로 바꾸기"(패키지의 도면 사본)가 쓴다.
 * 객체·정의는 붙여넣기·디자인센터와 같은 정의 복사기(`layertools/clone.ts` `DefinitionCopier`)로 옮기고 표 기록 이름만 결합 규칙으로
 * 바꾼다(616차 — 전에는 참조 편집의 가져오기를 써서 다중 지시선·여러 줄·테이블을 결합 블록에서 뺐다. AutoCAD 결합은 외부 참조의 객체를
 * 블록 참조로 바꾼다 — BINDTYPE·Bind 도움말). 다중 지시선·테이블·여러 줄 스타일(사전 항목)은 붙여넣기처럼 같은 이름이면 이 도면 것.
 * 763차: 참조 도면 안의 외부 참조(중첩)도 연결해 두었으면 함께 보통 블록이 되고, 자르기(XCLIP)와 도면층 선종류의 재지정이 남고, BINDTYPE 1이면
 * 앞머리 없이 들인다.
 * 766차: 참조 도면의 이미지와 PDF · DWF · DGN 밑그림도 정의와 함께 들인다. 상대 경로는 참조 파일의 폴더에서 푼 것으로 고쳐 적는다.
 * 한계: 연결하지 않은 중첩 참조는 결합 블록에 넣지 않는다.
 */
import type { BlockDef, CadDocument, Entity, Layer } from '../../core/model';
import { MODEL_SPACE, tableKey } from '../../core/model';
import { type EditOp, applyOps } from '../session';
import { DefinitionCopier } from '../layertools/clone';
import { pathThrough } from '../util/refpath';
import { bindMapper } from './names';

/** 중첩을 펼치는 깊이(app/refs.ts와 같다) */
const MAX_NEST = 8;

export interface BindResult {
  ops: EditOp[];
  /** 결합 블록에 넣은 객체 수 */
  entities: number;
  /** 옮길 수 없어 뺀 객체 수 */
  skipped: number;
  /** 연결하지 않아(또는 덮어씌운 것이라) 넣지 않은 중첩 외부 참조 수 */
  nested: number;
}

export interface BindOptions {
  /** 참조 블록 → 연결한 참조 도면(중첩 참조도 함께 결합한다). 없거나 연결하지 않았으면 null */
  nested?: (def: BlockDef) => CadDocument | null;
  /**
   * 묶기 전 이 도면의 도면층(795차). 여럿을 차례로 묶을 때 준다: 앞의 것을 묶으며 `배경|벽`이 없어져, 다른 참조 안에 또 든 같은 배경이 이 도면에서 바꾼 색과 켜고 끔을 잃었다
   */
  layers?: ReadonlyMap<string, Layer>;
  /** BINDTYPE 1: INSERT처럼 앞머리 없이 들인다. 같은 이름은 이 도면의 것 */
  plain?: boolean;
}

/** 도면의 표만 새로 만든 사본: 먼저 들인 것을 보며 다음 이름을 고른다 */
export const tablesCopy = (d: CadDocument): CadDocument => ({
  ...d,
  layers: new Map(d.layers),
  linetypes: new Map(d.linetypes),
  textStyles: new Map(d.textStyles),
  dimStyles: new Map(d.dimStyles),
  blocks: new Map(d.blocks),
  blockRecords: new Map(d.blockRecords),
  objects: new Map(d.objects),
  entityIndex: new Map(),
});

const isXref = (b: BlockDef | undefined) => !!b && !!(b.flags & 4);

export function bindXrefOps(host: CadDocument, blockKey: string, xdoc: CadDocument, newHandle: () => string, opt: BindOptions = {}): BindResult | null {
  const key = tableKey(blockKey);
  const def = host.blocks.get(key);
  if (!def || !isXref(def)) return null;
  const work = tablesCopy(host);
  const ops: EditOp[] = [];
  const run = (list: readonly EditOp[]) => {
    applyOps(work, list);
    for (const o of list) ops.push(o);
  };
  let skipped = 0;
  let nested = 0;
  /** 의존 기호(`이름|…`)를 지울 참조들 */
  const gone = [def.name];
  const done = new Map<string, string>();

  /** 이 도면이나 이 도면의 다른 참조가 그 이름의 참조를 아직 쓰는지 */
  const usedElsewhere = (k: string): boolean => {
    for (const [bk, b] of host.blocks) {
      if (bk === key) continue;
      if (isXref(b) ? bk !== k && isXref(opt.nested?.(b)?.blocks.get(k)) : b.entities.some((e) => e.type === 'INSERT' && tableKey(e.block) === k)) return true;
    }
    return false;
  };

  /** 참조 도면 src의 모형을 이 도면의 객체로. chain = 담은 참조 도면들(순환을 멈춘다), via = 이 도면에서 본 src의 경로 */
  const content = (src: CadDocument, prefix: string, owner: string, chain: readonly CadDocument[], via: string): Entity[] => {
    const outer = chain[chain.length - 1];
    const inside = new Map<string, string>();
    const placed = new Set<string>();
    for (const b of src.blocks.values()) for (const e of b.entities) if (e.type === 'INSERT') placed.add(tableKey(e.block));
    const bound = bindMapper(work, prefix);
    for (const [k, b] of src.blocks) {
      // 덮어씌운(오버레이) 중첩 참조는 이 도면에 보이지 않는다
      const doc = isXref(b) && !(b.flags & 8) && placed.has(k) ? opt.nested?.(b) : null;
      if (!doc || doc === src || chain.includes(doc) || chain.length >= MAX_NEST) continue;
      const name = done.get(k) ?? nestedBlock(b, doc, [...chain, src], bound, pathThrough(via, b.xrefPath ?? ''));
      done.set(k, name);
      inside.set(k, name);
    }
    const cp = new DefinitionCopier(src, work, newHandle, {
      // 앞머리 없이 들일 때도 외부 참조와 같은 이름의 블록은 그 참조가 될 수 없다
      rename: opt.plain ? (kind, name) => (kind === 'block' && isXref(work.blocks.get(tableKey(name))) ? bound(kind, name) : name) : bound,
      layerFrom: (s) => (opt.layers ?? host.layers).get(tableKey(`${prefix}|${s}`)) ?? (outer && outer.header.get('$VISRETAIN') !== 0 ? outer.layers.get(tableKey(`${prefix}|${s}`)) : undefined),
      xref: (b) => inside.get(tableKey(b.name)) ?? null,
      path: (p) => pathThrough(via, p),
    });
    const list: Entity[] = [];
    for (const e of src.blocks.get(MODEL_SPACE)?.entities ?? []) {
      if (e.type === 'INSERT' && isXref(src.blocks.get(tableKey(e.block))) && !inside.has(tableKey(e.block))) nested++;
      else list.push(e);
    }
    const ents = cp.entities(list, owner, false);
    for (const n of cp.skipped.values()) skipped += n;
    run(cp.finish());
    return ents;
  };

  /** 중첩 참조를 보통 블록으로. 이 도면에 그 이름의 것이 없거나 이 참조 때문에만 있으면 그 이름으로 */
  const nestedBlock = (b: BlockDef, doc: CadDocument, chain: readonly CadDocument[], bound: ReturnType<typeof bindMapper>, via: string): string => {
    const k = tableKey(b.name);
    const have = work.blocks.get(k);
    const mine = !have || (isXref(have) && k !== key && !usedElsewhere(k));
    const name = mine ? b.name : bound('block', b.name);
    const rec = mine ? host.blockRecords.get(k) : undefined;
    const recordHandle = (mine && have?.recordHandle) || newHandle();
    const entities = content(doc, b.name, recordHandle, chain, via);
    if (mine) gone.push(b.name);
    if (!rec) run([{ kind: 'blockRecord', key: tableKey(name), before: null, after: { name, handle: recordHandle, flags: 0, insertUnits: 0, explodable: true, scalable: true } }]);
    const base = mine && have ? have : { handle: newHandle(), endHandle: newHandle() };
    run([{ kind: 'blockDef', key: tableKey(name), before: (mine && have) || null, after: { ...base, name, recordHandle, basePoint: { ...b.basePoint }, flags: 0, xrefPath: undefined, xrefUnloaded: undefined, entities } }]);
    return name;
  };

  const ents = content(xdoc, def.name, def.recordHandle, [], def.xrefPath ?? '');
  const removed = (k: string) => gone.some((n) => k.startsWith(`${tableKey(n)}|`));
  for (const [k, l] of host.layers) if (removed(k)) ops.push({ kind: 'layer', key: k, before: l, after: null });
  for (const [k, l] of host.linetypes) if (removed(k)) ops.push({ kind: 'linetype', key: k, before: l, after: null });
  for (const [k, s] of host.textStyles) if (removed(k)) ops.push({ kind: 'textStyle', key: k, before: s, after: null });
  for (const [k, s] of host.dimStyles) if (removed(k)) ops.push({ kind: 'dimStyle', key: k, before: s, after: null });
  for (const [k, b] of host.blocks)
    if (removed(k)) {
      ops.push({ kind: 'blockDef', key: k, before: b, after: null });
      const r = host.blockRecords.get(k);
      if (r) ops.push({ kind: 'blockRecord', key: k, before: r, after: null });
    }
  ops.push({ kind: 'blockDef', key, before: def, after: { ...def, flags: def.flags & ~(4 | 8 | 16 | 32 | 64), xrefPath: undefined, xrefUnloaded: undefined, entities: ents } });
  return { ops, entities: ents.length, skipped, nested };
}
