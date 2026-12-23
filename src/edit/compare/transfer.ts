/**
 * 비교 도면의 객체를 옮길 때 쓰는 도우미와 스냅샷 도면 만들기(DOM 없음).
 *
 * 스냅샷 도면에 넣는 비교 도면 객체의 정의는 붙여넣기(PASTECLIP)와 같은 정의 가져오기(app/pastedeps.ts copyDependencies —
 * 정의 복사기)로 넣는다: 없는 도면층·선종류·문자/치수/다중 지시선/테이블/여러 줄 스타일·블록을 함께(같은 이름이면 받는 도면의 것),
 * 익명 블록(*U, *D, *T …)은 늘 새 번호로(치수 그림처럼 이름이 파일마다 우연히 같기 때문이다). 이름이 같고 내용이 다른 블록은
 * 앞에 `_$0$_`를 붙인 새 이름으로(importNaming, 762차 — 전에는 받는 도면의 정의를 써서 바뀐 모양이 오지 않았다). 613차 — 전에는 따로 셈한 계획
 * (planImport)으로 도면층·선종류·문자/치수 스타일·블록만 넣어 다중 지시선·여러 줄 스타일과 치수 스타일의 문자 스타일(DIMTXSTY)이
 * 스냅샷 도면 표에 없는 이름·핸들을 가리켰다.
 */
import type { CadDocument, CadColor, Entity, LwPolylineEntity, LwVertex } from '../../core/model';
import { MODEL_SPACE, entityDefaults, normalizeHandle, tableKey } from '../../core/model';
import { nearestAci } from '../../core/color';
import { finalizeDocument } from '../../core/finalize';
import { parseCompareColor } from './settings';
import { packLw } from '../../core/lwpoly';
import { applyOps } from '../session';
import { copyDependencies } from '../../app/pastedeps';
import { type CopierNaming, isArrowBlock } from '../layertools/clone';
import { DrawingComparer, hiddenLayers } from './match';
import { DEFAULT_OPTIONS, plainBlockName } from './signature';

/** 객체를 새로 넣을 수 있게: 핸들·확장 사전·반응자·원본 바이트를 지운다(속성 포함) */
export function stripEntity<T extends Entity>(e: T): T {
  e.handle = '';
  delete e.xdict;
  delete e.reactors;
  delete e.dwgRaw;
  delete e.owner;
  // 다른 도면의 이미지 반응자 핸들(159차)
  if (e.type === 'IMAGE' || e.type === 'WIPEOUT') delete e.imageDefReactor;
  if (e.type === 'INSERT') for (const a of e.attribs) stripEntity(a as Entity);
  return e;
}

/** 문서에서 쓰인 가장 큰 핸들 다음부터 새 핸들을 주는 함수(끝나면 $HANDSEED를 맞춘다) */
export function handleAllocator(doc: CadDocument): { next: () => string; commit: () => void } {
  let max = 0n;
  const see = (h: string | undefined) => {
    if (!h) return;
    try {
      const v = BigInt('0x' + h);
      if (v > max) max = v;
    } catch {
      /* 핸들이 아닌 값 */
    }
  };
  for (const h of doc.entityIndex.keys()) see(h);
  for (const h of doc.objects.keys()) see(h);
  for (const b of doc.blocks.values()) {
    see(b.handle);
    see(b.recordHandle);
    see(b.endHandle);
    for (const e of b.entities) see(e.handle);
  }
  for (const t of [doc.layers, doc.linetypes, doc.textStyles, doc.dimStyles, doc.views, doc.ucs, doc.appIds, doc.blockRecords] as Map<string, { handle: string }>[]) for (const r of t.values()) see(r.handle);
  for (const v of doc.vports) see(v.handle);
  for (const t of doc.tableHeads?.values() ?? []) see(t.handle);
  const seed = doc.header.get('$HANDSEED');
  if (typeof seed === 'string') {
    try {
      const v = BigInt('0x' + seed) - 1n;
      if (v > max) max = v;
    } catch {
      /* 무시 */
    }
  }
  let n = max;
  return {
    next: () => {
      n += 1n;
      return normalizeHandle(n.toString(16));
    },
    commit: () => {
      doc.header.set('$HANDSEED', normalizeHandle((n + 1n).toString(16)));
    },
  };
}

/**
 * 비교 도면(src)의 블록을 들일 때의 이름: 받는 도면(dst)에 같은 이름이 있고 내용이 다르면 `_$0$_이름`(AutoCAD 도움말
 * 「COMPAREIMPORT」의 예 — chair가 _$0$_chair로), 그 이름도 다른 내용으로 있으면 번호를 올린다. 내용이 같거나 앞서 들인 것이 같으면
 * 그 정의를 쓴다(정한 것 — 도움말은 내용이 같은 때를 적지 않는다). 내용은 해치와 특성까지 본다. renamed는 이름을 바꾼 블록.
 * 비교 도면의 이름에 이미 앞머리가 있으면 겹치지 않고 번호만 올린다: 겹치면 다시 비교할 때 같은 블록으로 보지 못한다.
 */
export function importNaming(src: CadDocument, dst: CadDocument, tolerance = DEFAULT_OPTIONS.tolerance): CopierNaming & { readonly renamed: Map<string, string> } {
  const cmp = new DrawingComparer(src, dst, { tolerance, text: true, hatch: true, props: 127 });
  const renamed = new Map<string, string>();
  const given = new Set<string>();
  return {
    renamed,
    rename(kind, name) {
      const key = tableKey(name);
      const def = kind === 'block' ? src.blocks.get(key) : undefined;
      if (!def || def.flags & 4 || isArrowBlock(name) || !dst.blocks.has(key)) return name;
      const done = renamed.get(key);
      if (done) return done;
      if (cmp.blockEqual(key, key)) return name;
      for (let n = 0; ; n++) {
        const to = `_$${n}$_${plainBlockName(def.name)}`;
        const k = tableKey(to);
        // 비교 도면이 스스로 쓰는 이름과 다른 블록에 준 이름은 비운다
        if (given.has(k) || (dst.blocks.has(k) ? !cmp.blockEqual(key, k) : src.blocks.has(k))) continue;
        given.add(k);
        renamed.set(key, to);
        return to;
      }
    },
  };
}

/** 비교 색상 글 → 도면층 색 */
export function layerColor(text: string, fallbackAci: number): CadColor {
  const c = parseCompareColor(text);
  if (!c) return { aci: fallbackAci };
  if ('aci' in c) return { aci: c.aci };
  return { aci: nearestAci(c.rgb), rgb: c.rgb };
}

export const SNAPSHOT_LAYERS = {
  current: '비교-현재 도면에서만',
  common: '비교-차이 없음',
  compare: '비교-비교 도면에서만',
  cloud: '비교-구름형 리비전',
} as const;

export interface SnapshotInput {
  current: CadDocument;
  compare: CadDocument;
  /** 현재 도면에서만 있는 객체 핸들 */
  onlyCurrent: Iterable<string>;
  /** 비교 도면에서만 있는 객체 핸들 */
  onlyCompare: Iterable<string>;
  /** 구름 정점 목록 */
  clouds: LwVertex[][];
  colors: { current: string; compare: string; common: string; cloud: number };
}

/**
 * 스냅샷 도면: 현재 도면의 사본에서 모형 공간 객체를 "현재 도면에서만"·"차이 없음" 도면층으로, 비교 도면에만 있는
 * 객체를 붙여넣기처럼 가져와 "비교 도면에서만" 도면층으로, 구름을 "구름형 리비전" 도면층으로 옮긴다.
 * 객체 색은 ByLayer(도면층 색 = 비교 색상). 블록 안 객체는 원래 색을 지킨다. 끄거나 동결한 도면층의 객체는 비교하지 않았으니
 * 그 도면층에 그대로 둔다(보이지 않는 채로 — 762차).
 */
export function buildSnapshot(inp: SnapshotInput): { doc: CadDocument; counts: { current: number; common: number; compare: number; clouds: number } } {
  const doc = structuredClone(inp.current);
  const alloc = handleAllocator(doc);
  const ms = doc.blocks.get(MODEL_SPACE);
  if (!ms) throw new Error('모형 공간이 없습니다');
  const addLayer = (name: string, color: CadColor) => {
    const key = tableKey(name);
    const cur = doc.layers.get(key);
    if (cur) {
      cur.color = color;
      cur.off = false;
      cur.frozen = false;
      return;
    }
    doc.layers.set(key, { name, handle: alloc.next(), flags: 0, color, off: false, frozen: false, locked: false, linetype: 'Continuous', lineweight: -3, plot: true, transparency: 255 });
  };
  addLayer(SNAPSHOT_LAYERS.current, layerColor(inp.colors.current, 82));
  addLayer(SNAPSHOT_LAYERS.common, layerColor(inp.colors.common, 253));
  addLayer(SNAPSHOT_LAYERS.compare, layerColor(inp.colors.compare, 1));
  addLayer(SNAPSHOT_LAYERS.cloud, { aci: inp.colors.cloud });
  const onlyCur = new Set(inp.onlyCurrent);
  const counts = { current: 0, common: 0, compare: 0, clouds: 0 };
  const byLayer = (e: Entity, layer: string) => {
    e.layer = layer;
    e.color = { aci: 256 };
    delete e.dwgRaw;
  };
  const hidden = hiddenLayers(inp.current, inp.compare);
  for (const e of ms.entities) {
    if (e.type === 'VIEWPORT' || hidden?.(e.layer)) continue;
    const cur = onlyCur.has(e.handle);
    byLayer(e, cur ? SNAPSHOT_LAYERS.current : SNAPSHOT_LAYERS.common);
    if (cur) counts.current++;
    else counts.common++;
  }
  // 비교 도면에만 있는 객체(붙여넣기처럼)
  const want = new Set(inp.onlyCompare);
  const src = inp.compare.blocks.get(MODEL_SPACE)?.entities ?? [];
  const list = src.filter((e) => want.has(e.handle)).map((e) => stripEntity(structuredClone(e)));
  // 붙여넣기와 같은 정의 가져오기를 이 문서에 바로 넣는다(list는 이 도면의 이름·핸들을 가리키게 바뀐다 — 613차)
  applyOps(doc, copyDependencies(inp.compare, doc, list, ms.recordHandle, alloc.next, importNaming(inp.compare, doc)));
  for (const e of list) {
    e.handle = alloc.next();
    e.owner = ms.recordHandle;
    if (e.type === 'INSERT')
      for (const a of e.attribs) {
        a.handle = alloc.next();
        a.owner = e.handle;
      }
    byLayer(e, SNAPSHOT_LAYERS.compare);
    e.paperSpace = undefined;
    ms.entities.push(e);
    counts.compare++;
  }
  for (const vs of inp.clouds) {
    if (vs.length < 2) continue;
    const c: LwPolylineEntity = {
      type: 'LWPOLYLINE',
      ...entityDefaults(),
      handle: alloc.next(),
      owner: ms.recordHandle,
      layer: SNAPSHOT_LAYERS.cloud,
      ...packLw(vs),
      closed: true,
      plinegen: false,
      constantWidth: 0,
      elevation: 0,
    };
    ms.entities.push(c);
    counts.clouds++;
  }
  alloc.commit();
  finalizeDocument(doc);
  return { doc, counts };
}
