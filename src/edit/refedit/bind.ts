/**
 * 외부 참조 결합(BIND, UI 없음): 외부 참조 블록을 참조 도면의 모형 공간 객체를 담은 보통 블록으로 바꾸는 작업.
 * 이름 있는 객체는 `XREF$0$이름`으로 들어오고(도면층 상태는 호스트의 `XREF|도면층` 재지정), 호스트의 외부 참조 의존 기호
 * (`XREF|이름`)는 지운다. -XREF 결합(B)과 전송(ETRANSMIT)의 "외부 참조를 결합으로 바꾸기"(패키지의 도면 사본)가 쓴다.
 * 객체·정의는 붙여넣기·디자인센터와 같은 정의 복사기(`layertools/clone.ts` `DefinitionCopier`)로 옮기고 표 기록 이름만 결합 규칙으로
 * 바꾼다(616차 — 전에는 참조 편집의 가져오기를 써서 다중 지시선·여러 줄·테이블을 결합 블록에서 뺐다. AutoCAD 결합은 외부 참조의 객체를
 * 블록 참조로 바꾼다 — BINDTYPE·Bind 도움말). 다중 지시선·테이블·여러 줄 스타일(사전 항목)은 붙여넣기처럼 같은 이름이면 이 도면 것.
 * 한계: 참조 도면 안의 외부 참조(중첩)와 파일을 가리키는 이미지·언더레이는 결합 블록에 넣지 않는다.
 */
import type { CadDocument, Entity } from '../../core/model';
import { MODEL_SPACE, tableKey } from '../../core/model';
import type { EditOp } from '../session';
import { DefinitionCopier } from '../layertools/clone';
import { bindMapper } from './names';

export interface BindResult {
  ops: EditOp[];
  /** 결합 블록에 넣은 객체 수 */
  entities: number;
  /** 옮길 수 없어 뺀 객체 수 */
  skipped: number;
  /** 넣지 않은 중첩 외부 참조 수 */
  nested: number;
}

export function bindXrefOps(host: CadDocument, blockKey: string, xdoc: CadDocument, newHandle: () => string): BindResult | null {
  const key = tableKey(blockKey);
  const def = host.blocks.get(key);
  if (!def || !(def.flags & 4)) return null;
  const xname = def.name;
  const cp = new DefinitionCopier(xdoc, host, newHandle, {
    rename: bindMapper(host, xname),
    layerFrom: (s) => host.layers.get(tableKey(`${xname}|${s}`)),
  });
  const list: Entity[] = [];
  let nested = 0;
  for (const e of xdoc.blocks.get(MODEL_SPACE)?.entities ?? []) {
    if (e.type === 'INSERT' && (xdoc.blocks.get(tableKey(e.block))?.flags ?? 0) & 4) {
      nested++;
      continue;
    }
    list.push(e);
  }
  const ents = cp.entities(list, def.recordHandle, false);
  let skipped = 0;
  for (const n of cp.skipped.values()) skipped += n;
  const ops: EditOp[] = cp.finish();
  const dep = `${tableKey(xname)}|`;
  for (const [k, l] of host.layers) if (k.startsWith(dep)) ops.push({ kind: 'layer', key: k, before: l, after: null });
  for (const [k, l] of host.linetypes) if (k.startsWith(dep)) ops.push({ kind: 'linetype', key: k, before: l, after: null });
  for (const [k, s] of host.textStyles) if (k.startsWith(dep)) ops.push({ kind: 'textStyle', key: k, before: s, after: null });
  for (const [k, s] of host.dimStyles) if (k.startsWith(dep)) ops.push({ kind: 'dimStyle', key: k, before: s, after: null });
  for (const [k, b] of host.blocks)
    if (k.startsWith(dep)) {
      ops.push({ kind: 'blockDef', key: k, before: b, after: null });
      const r = host.blockRecords.get(k);
      if (r) ops.push({ kind: 'blockRecord', key: k, before: r, after: null });
    }
  ops.push({ kind: 'blockDef', key, before: def, after: { ...def, flags: def.flags & ~(4 | 8 | 16 | 32 | 64), xrefPath: undefined, xrefUnloaded: undefined, entities: ents } });
  return { ops, entities: ents.length, skipped, nested };
}
