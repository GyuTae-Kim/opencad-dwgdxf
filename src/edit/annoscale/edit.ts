/**
 * 주석 객체 편집(순수 함수): 주석 켜기·끄기, 축척 추가·삭제, 보이는 축척 바꾸기(CANNOSCALE), 위치 재설정(ANNORESET),
 * 다른 편집을 따라가기(이동·회전·축척), 복사본의 레코드 복제, 새로 만든 객체를 주석 객체로.
 *
 * 쓰는 형식: 모든 종류가 AutoCAD 컨텍스트 레코드(축척마다 하나, 보이는 축척이 290 = 1)다. 레코드의 340은 SCALE 핸들이므로
 * 축척 리스트가 도면에 있어야 한다(부르는 쪽이 먼저 만든다).
 * - TEXT·MTEXT·블록 참조·한 줄 속성: 축척마다 위치·회전(닮음 변환). TEXT·MTEXT는 `AcadAnnotative {1, 1}`, 속성은 `{1, 0}`.
 * - 치수·해치·다중 지시선: 객체의 정의(측정점·경계·지시선 꼭짓점)는 그대로이고 주석 부분만 축척을 따른다 — 치수는 축척마다
 *   그 배율(DIMSCALE)로 다시 그린 익명 블록과 문자 위치, 해치는 축척마다 패턴 선, 다중 지시선은 축척마다 컨텍스트 자료.
 *   치수·해치는 `AcadAnnotative {1, 1}`, 다중 지시선은 MULTILEADER 293 = 1. 해치의 뷰포트별 모음
 *   (ACDB_ANNOTATIONSCALE_VIEW_COLLECTION)은 레코드를 다시 만들 때 지운다(AutoCAD가 다시 만든다).
 * - 예전 빌드의 자체 기록(OPENCAD_ANNOSCALE, 치수·해치·다중 지시선의 축척 이름)은 계속 읽고, 그 객체를 편집하면
 *   (또는 앱이 도면을 열 때 upgradeOwnRecords로) AutoCAD 레코드로 바꾼다.
 * 모든 함수는 바뀐 객체(같으면 그 객체)를 돌려주고, 사전·레코드 편집은 ops에 더한다.
 */
import type { AttribEntity, BlockDef, BlockRecord, CadDocument, DictionaryObject, DimensionEntity, Entity, GenericObject, HatchEntity, InsertEntity, MLeaderEntity, MTextEntity, RawTag, TextEntity, Vec2 } from '../../core/model';
import { tableKey } from '../../core/model';
import { defpointsLayerDef, generateDimensionGeometry } from '../dim/generate';
import { measureText } from '../dim/textbox';
import type { EditOp } from '../session';
import {
  type BlkFields,
  CLASS_ATTRIB,
  CLASS_BLKREF,
  CLASS_MLEADER,
  CLASS_HATCH,
  CLASS_MTEXT,
  CLASS_TEXT,
  type ContextRecord,
  DIM_CLASSES,
  type MTextFields,
  type TextFields,
  addRecordOps,
  blkFields,
  blkRecordRaw,
  classVersion,
  contextChain,
  contextRecords,
  dimClassOf,
  dimFields,
  dimPointsOf,
  dimRecordRaw,
  ensureChain,
  hasRecordEntries,
  hatchFields,
  hatchLoopKind,
  hatchRecordRaw,
  mleaderFields,
  mleaderRecordRaw,
  mtextFields,
  parseRecord,
  mtextRecordRaw,
  removeRecordOps,
  removeViewCollectionOps,
  syncHatchViewsOps,
  retagRecord,
  rewriteRecordOps,
  textFields,
  textRecordRaw,
  withDimPoints,
} from './context';
import { withContext } from './mlctx';
import { ft } from '../../app/filetext';
import { type AnnoState, type ScaleIndex, type Similarity, annoKindOf, annoState, representation, scaleLines, scaleMLeader, simApply } from './represent';
import { type AnnoScale, changed, dictOf, factorOf, newDict, pendingObject, upper } from './scales';
import { annotativeFlag, blockAnnotative, dimStyleAnnotative, mleaderStyleAnnotative, ownRecord, textStyleAnnotative, withAnnotativeFlag, withOwnRecord } from './xdata';
import { attAnno } from './attrib';

export interface EditEnv {
  doc: CadDocument;
  alloc: () => string;
  idx: ScaleIndex;
  /** 이 변경에서 이미 쓴 블록 이름(대문자, 새 *D 이름이 겹치지 않게) */
  taken?: Set<string>;
  /** 치수 그림 익명 블록(대문자) → 그것을 가리키는 치수·치수 레코드 수(쓰이지 않게 된 블록을 지우려고, 처음 쓸 때 센다) */
  dimRefs?: Map<string, number>;
}

export interface Edited {
  entity: Entity;
  ops: EditOp[];
}

const RECORD_KINDS = new Set(['text', 'mtext', 'insert', 'dim', 'hatch', 'mleader']);
const SIM_KINDS = new Set(['text', 'mtext', 'insert']);

/** AutoCAD 레코드로 쓰는 종류인지(TEXT·MTEXT·블록 참조·치수·해치·다중 지시선) */
export function usesRecords(e: Entity): boolean {
  const k = annoKindOf(e);
  return !!k && RECORD_KINDS.has(k);
}

/** 닮음 변환으로 축척 표현을 옮기는 종류(TEXT·MTEXT·블록 참조) */
function simKind(e: Entity): boolean {
  const k = annoKindOf(e);
  return !!k && SIM_KINDS.has(k);
}

/** 정의는 그대로이고 주석 부분만 축척을 따르는 종류(치수·해치·다중 지시선) */
export function isPartKind(e: Entity): boolean {
  return e.type === 'DIMENSION' || e.type === 'HATCH' || e.type === 'MULTILEADER';
}

function scaleOf(env: EditEnv, name: string): AnnoScale {
  const s = env.idx.name(name);
  if (!s) throw new Error(`축척 ${ft(name)}을(를) 찾지 못했습니다.`);
  return s;
}

function handleOf(env: EditEnv, name: string): string {
  const s = scaleOf(env, name);
  if (!s.handle) throw new Error('축척 리스트가 도면에 없습니다.');
  return upper(s.handle);
}

// ---------------------------------------------------------------------------
// 객체 데이터 → 레코드 필드
// ---------------------------------------------------------------------------

function textFieldsOf(t: TextEntity | AttribEntity): TextFields {
  return { halign: t.halign, rotation: t.rotation, insert: { x: t.insert.x, y: t.insert.y }, align: t.alignPoint ? { x: t.alignPoint.x, y: t.alignPoint.y } : { x: 0, y: 0 } };
}

function mtextFieldsOf(doc: CadDocument, m: MTextEntity): MTextFields {
  let dir = m.direction;
  if (!dir || Math.hypot(dir.x, dir.y, dir.z) < 1e-12) dir = { x: Math.cos(m.rotation), y: Math.sin(m.rotation), z: 0 };
  let ext = { w: 0, h: 0 };
  try {
    ext = measureText(m.text, m.height, doc.textStyles.get(tableKey(m.style)));
  } catch {
    /* 범위를 모르면 0(AutoCAD가 다시 계산한다) */
  }
  const f: MTextFields = {
    attachment: m.attachment,
    direction: dir,
    insert: { ...m.insert },
    width: m.width,
    rectHeight: m.rectHeight ?? 0,
    extWidth: m.width > 0 ? Math.min(ext.w, m.width) : ext.w,
    extHeight: ext.h,
    columnType: m.columns?.type ?? 0,
  };
  if (m.columns?.type) {
    f.columnCount = m.columns.count;
    f.columnWidth = m.columns.width;
    f.gutter = m.columns.gutter;
    f.autoHeight = m.columns.autoHeight;
    f.flowReversed = m.columns.flowReversed;
    if (m.columns.type === 2 && !m.columns.autoHeight) f.columnHeights = Array.from({ length: m.columns.count }, (_, k) => m.columns!.heights[k] ?? 0);
  } else if (!(m.rectHeight && m.rectHeight > 0)) {
    // 열이 없고 정의 높이도 없는 MTEXT: AutoCAD는 동적 열 하나(폭 = MTEXT 폭, 자동 높이 아님)로 쓴다(공개 도면 레코드 160여 개 모두).
    // 거터·높이는 만들 때 값이 남는 칸이라 모른다: 거터는 문자 높이 × 5(공개 도면 일곱 묶음 중 셋이 이 비), 높이는 0(실물에도 있다)
    f.columnType = 2;
    f.columnCount = 1;
    f.columnWidth = m.width;
    f.gutter = m.height * 5;
    f.autoHeight = false;
    f.flowReversed = false;
    f.columnHeights = [0];
  }
  return f;
}

function blkFieldsOf(e: InsertEntity): BlkFields {
  return { rotation: e.rotation, insert: { ...e.insert }, scale: { ...e.scale } };
}

/** 객체(지금 데이터)의 레코드 원시 태그. prev: 바꿔 쓰는 레코드(모델에 없는 값 — 치수 화살표 뒤집기 — 을 이어받는다) */
function recordRawOf(env: EditEnv, e: Entity, scaleH: string, isDefault: boolean, prev?: ContextRecord | null): { type: string; raw: RawTag[] } | null {
  const ver = classVersion(env.doc);
  switch (e.type) {
    case 'DIMENSION': {
      const cls = dimClassOf(e);
      const old = prev && prev.kind === 'dim' ? dimFields(prev) : null;
      return {
        type: cls,
        raw: dimRecordRaw(ver, isDefault, scaleH, cls, {
          block: e.block,
          textPos: { x: e.textMid.x, y: e.textMid.y },
          textDefault: !(e.dimType & 0x80),
          textRotation: e.textRotation || 0,
          flip1: old?.flip1,
          flip2: old?.flip2,
          flags: old?.flags,
          points: dimPointsOf(e, cls),
        }),
      };
    }
    case 'HATCH': {
      const s = env.idx.handle(scaleH);
      return {
        type: CLASS_HATCH,
        raw: hatchRecordRaw(ver, isDefault, scaleH, { lines: e.solid ? [] : e.patternLines, factor: s ? factorOf(s) : 1, angle: e.patternAngle || 0, loops: e.paths.map(hatchLoopKind) }),
      };
    }
    case 'MULTILEADER':
      return { type: CLASS_MLEADER, raw: mleaderRecordRaw(ver, isDefault, scaleH, e.context) };
    case 'TEXT':
      return { type: CLASS_TEXT, raw: textRecordRaw(ver, isDefault, scaleH, textFieldsOf(e as TextEntity)) };
    case 'ATTRIB':
      return { type: CLASS_ATTRIB, raw: textRecordRaw(ver, isDefault, scaleH, textFieldsOf(e as AttribEntity), true) };
    case 'MTEXT':
      return { type: CLASS_MTEXT, raw: mtextRecordRaw(ver, isDefault, scaleH, mtextFieldsOf(env.doc, e)) };
    case 'INSERT':
      return { type: CLASS_BLKREF, raw: blkRecordRaw(ver, isDefault, scaleH, blkFieldsOf(e)) };
    default:
      return null;
  }
}

/** 축척 k배(같은 자리)의 객체: 문자 높이·여러 줄 문자 폭·블록 축척과 속성(삽입점 기준) */
export function scaledInPlace<T extends Entity>(e: T, k: number): T {
  switch (e.type) {
    case 'TEXT':
    case 'ATTRIB':
    case 'ATTDEF': {
      const t = e as TextEntity;
      const out = { ...t, height: t.height * k } as TextEntity;
      // 정렬·맞춤 문자는 두 점 사이 거리도 바뀐다
      if (t.alignPoint && (t.halign === 3 || t.halign === 5)) out.alignPoint = { x: t.insert.x + (t.alignPoint.x - t.insert.x) * k, y: t.insert.y + (t.alignPoint.y - t.insert.y) * k, z: t.alignPoint.z };
      return out as unknown as T;
    }
    case 'MTEXT': {
      const m = e as MTextEntity;
      const out: MTextEntity = { ...m, height: m.height * k, width: m.width * k };
      if (m.rectHeight) out.rectHeight = m.rectHeight * k;
      if (m.columns) out.columns = { ...m.columns, width: m.columns.width * k, gutter: m.columns.gutter * k, heights: m.columns.heights.map((h) => h * k) };
      return out as unknown as T;
    }
    case 'INSERT': {
      const b = e as InsertEntity;
      const sim: Similarity = { from: b.insert, to: b.insert, rot: 0, k };
      return {
        ...b,
        scale: { x: b.scale.x * k, y: b.scale.y * k, z: b.scale.z * k },
        columnSpacing: b.columnSpacing * k,
        rowSpacing: b.rowSpacing * k,
        attribs: b.attribs.map((a) => {
          const p = simApply(sim, a.insert);
          const out = { ...a, insert: { x: p.x, y: p.y, z: a.insert.z }, height: a.height * k };
          if (a.alignPoint) {
            const q = simApply(sim, a.alignPoint);
            out.alignPoint = { x: q.x, y: q.y, z: a.alignPoint.z };
          }
          return out;
        }),
      } as unknown as T;
    }
    case 'HATCH': {
      const h = e as HatchEntity;
      if (h.solid || !h.patternLines.length) return e;
      return { ...h, patternLines: scaleLines(h.patternLines, k) } as unknown as T;
    }
    case 'MULTILEADER':
      return scaleMLeader(e as MLeaderEntity, k) as unknown as T;
    default:
      return e;
  }
}

// ---------------------------------------------------------------------------
// 치수 그림 다시 만들기(DIMSCALE = 배율)
// ---------------------------------------------------------------------------

/**
 * 치수의 그림을 DIMSCALE 재지정(없으면 스타일)으로 새 익명 블록에 다시 만든다.
 * 치수가 쓰던 블록은 그대로 둔다(다른 레코드가 가리킬 수 있다).
 */
export function regenerateDimension(env: EditEnv, d: DimensionEntity, dimscale: number | null, ops: EditOp[]): DimensionEntity {
  const doc = env.doc;
  const overrides: Record<number, string | number> = { ...(d.overrides ?? {}) };
  if (dimscale === null) delete overrides[40];
  else overrides[40] = dimscale;
  const out: DimensionEntity = { ...d, overrides: Object.keys(overrides).length ? overrides : undefined };
  const g = generateDimensionGeometry(doc, out);
  out.textMid = g.textMid;
  out.measurement = g.measurement;
  // 같은 편집이 쓰는 블록 이름(확정 고리 — 명령이 만든 블록 열쇠, MATCHPROP — 대상들이 함께 쓰는 이름 모음)
  const taken = (env.taken ??= new Set());
  // 화살촉 블록(611차): 도면·이 작업·같은 편집(taken)에 있으면 다시 만들지 않고, 만든 것은 taken에 적는다
  // (전에는 주석 치수 스타일로 그린 치수의 확정 고리·MATCHPROP 대상 여럿이 명령·앞 대상이 만든 화살촉 블록 작업을 또 만들어,
  // 뒤 정의가 앞 정의를 덮고 앞 정의 객체의 핸들이 객체 색인에 남았다 — 도면 속성 「객체 수」가 저장하고 다시 연 도면보다 많았다)
  const pendingBlock = (name: string) => doc.blocks.has(tableKey(name)) || taken.has(tableKey(name)) || ops.some((o) => o.kind === 'blockDef' && o.key === tableKey(name) && o.after);
  for (const ab of g.arrowBlocks) {
    if (pendingBlock(ab.name)) continue;
    const key = tableKey(ab.name);
    taken.add(key);
    const rec: BlockRecord = { name: ab.name, handle: env.alloc(), flags: 0, insertUnits: 0, explodable: true, scalable: true };
    for (const x of ab.entities) {
      x.handle = env.alloc();
      x.owner = rec.handle;
    }
    ops.push({ kind: 'blockRecord', key, before: null, after: rec });
    ops.push({ kind: 'blockDef', key, before: null, after: { name: ab.name, handle: env.alloc(), recordHandle: rec.handle, basePoint: { x: 0, y: 0, z: 0 }, flags: 0, entities: ab.entities, endHandle: env.alloc() } });
  }
  // 정의점 도면층(610차): 도면·같은 편집 작업에 없으면 치수 명령과 같은 꼴로 만든다
  // (전에는 화살촉 블록만 만들어 새 그림의 정의점 POINT가 도면층 표에 없는 Defpoints를 가리켰다)
  const dl = tableKey(g.defpointsLayer);
  if (g.defpointsLayer && !doc.layers.has(dl) && !ops.some((o) => o.kind === 'layer' && o.key === dl && o.after)) {
    ops.push({ kind: 'layer', key: dl, before: null, after: defpointsLayerDef(doc, g.defpointsLayer, env.alloc()) });
  }
  let n = 0;
  for (const k of [...doc.blocks.keys(), ...taken, ...ops.filter((o) => o.kind === 'blockDef').map((o) => o.key)]) {
    const m = /^\*D(\d+)$/.exec(k);
    if (m) n = Math.max(n, Number(m[1]));
  }
  const name = `*D${n + 1}`;
  const key = tableKey(name);
  taken.add(key);
  const recH = env.alloc();
  ops.push({ kind: 'blockRecord', key, before: null, after: { name, handle: recH, flags: 1, insertUnits: 0, explodable: true, scalable: true } });
  for (const x of g.entities) {
    x.handle = env.alloc();
    x.owner = recH;
  }
  const def: BlockDef = { name, handle: env.alloc(), recordHandle: recH, basePoint: { x: 0, y: 0, z: 0 }, flags: 1, entities: g.entities, endHandle: env.alloc() };
  ops.push({ kind: 'blockDef', key, before: null, after: def });
  out.block = name;
  return out;
}

// ---------------------------------------------------------------------------
// 치수·해치·다중 지시선의 레코드(정의는 그대로, 주석 부분만 축척마다)
// ---------------------------------------------------------------------------

/** 보이는 축척 cur의 표현 e에서 축척 s의 표현. 치수는 그 배율(DIMSCALE)로 새 익명 블록에 다시 그린다 */
function repForScale(env: EditEnv, e: Entity, cur: string, s: AnnoScale, ops: EditOp[]): Entity {
  if (e.type === 'DIMENSION') return regenerateDimension(env, e, factorOf(s), ops);
  return scaledInPlace(e, factorOf(s) / env.idx.factor(cur));
}

/** 치수 그림 블록의 참조 수(처음 쓸 때 문서 전체를 센다) */
function dimRefs(env: EditEnv): Map<string, number> {
  if (env.dimRefs) return env.dimRefs;
  const m = new Map<string, number>();
  const inc = (name: string | undefined) => {
    if (!name) return;
    const k = tableKey(name);
    m.set(k, (m.get(k) ?? 0) + 1);
  };
  for (const b of env.doc.blocks.values()) for (const x of b.entities) if (x.type === 'DIMENSION') inc(x.block);
  for (const o of env.doc.objects.values()) {
    if (!DIM_CLASSES[o.type]) continue;
    const t = (o as GenericObject).raw?.find((r) => r.code === 2);
    if (t) inc(String(t.value).trim());
  }
  env.dimRefs = m;
  return m;
}

/**
 * 치수 레코드의 블록을 old에서 now로 바꾼 것을 센다. old를 가리키는 것이 없어지면(치수 객체가 쓰는 블록 keep은 빼고)
 * 그 익명 블록을 지운다 — 이 앱이 축척마다 다시 그린 그림이 쌓이지 않게.
 */
function moveDimBlockRef(env: EditEnv, old: string, now: string, keep: readonly string[], ops: EditOp[]): void {
  const refs = dimRefs(env);
  const nk = now ? tableKey(now) : '';
  if (nk) refs.set(nk, (refs.get(nk) ?? 0) + 1);
  const ok = old ? tableKey(old) : '';
  if (!ok || ok === nk) return;
  const n = (refs.get(ok) ?? 1) - 1;
  refs.set(ok, n);
  if (n > 0 || !/^\*D\d*$/.test(ok) || keep.some((k) => tableKey(k) === ok)) return;
  if (ops.some((o) => (o.kind === 'blockDef' || o.kind === 'blockRecord') && o.key === ok)) return;
  const def = env.doc.blocks.get(ok);
  const rec = env.doc.blockRecords.get(ok);
  if (def) ops.push({ kind: 'blockDef', key: ok, before: def, after: null });
  if (rec) ops.push({ kind: 'blockRecord', key: ok, before: rec, after: null });
}

/** 같은 변경에서 바꾼 레코드면 그 원시 태그 */
function rawNow(env: EditEnv, ops: readonly EditOp[], r: ContextRecord): RawTag[] {
  return (pendingObject<GenericObject>(env.doc, ops, r.handle)?.raw as RawTag[] | undefined) ?? r.raw;
}

/** 치수·해치·다중 지시선의 주석 표지(치수·해치 AcadAnnotative {1, 1}, 다중 지시선 293 = 1)를 켜고 자체 기록을 지운다 */
function markPart<T extends Entity>(e: T): T {
  const own = !!ownRecord(e.xdata);
  if (e.type === 'MULTILEADER') {
    if (!own && Number(e.props?.[293]) === 1) return e;
    return { ...e, props: { ...(e.props ?? {}), 293: 1 }, xdata: withOwnRecord(e.xdata, null) } as T;
  }
  if (!own && annotativeFlag(e.xdata) === true) return e;
  return { ...e, xdata: withOwnRecord(withAnnotativeFlag(e.xdata, true), null) } as T;
}

/**
 * 치수·해치·다중 지시선의 레코드를 지금 객체 e(보이는 축척 st.current의 표현)에서 만든다.
 * all이 거짓이면 레코드가 없는 축척(예전 빌드의 자체 기록)만, 참이면 모든 축척을 다시 만든다(다른 편집을 따라갈 때).
 * 새 상태(레코드가 모두 있는 상태)를 돌려준다. views가 참이면 해치의 뷰포트별 모음(HATCHVIEW)을 새 레코드에 맞춰 다시 만든다
 * (거짓이면 부르는 쪽이 뒤에서 한 번 맞춘다).
 */
function buildPartRecords(env: EditEnv, e: Entity, st: AnnoState, all: boolean, ops: EditOp[], release = true, views = true): { entity: Entity; st: AnnoState } {
  const missing = st.scales.filter((k) => !st.byScale.get(k));
  if (!all && !missing.length) return { entity: e, st };
  let out = e;
  const chain = ensureChain(env.doc, out, env.alloc, ops);
  if (chain.newXdict) out = { ...out, xdict: chain.newXdict };
  const hasDefault = st.records.some((r) => r.isDefault && st.byScale.get(env.idx.handle(r.scale)?.name.toUpperCase() ?? '') === r);
  const byScale = new Map(st.byScale);
  const records = [...st.records];
  const keep = out.type === 'DIMENSION' ? [out.block, ...(e.type === 'DIMENSION' ? [e.block] : [])] : [];
  for (const k of st.scales) {
    const rec = st.byScale.get(k) ?? null;
    if (rec && !all) continue;
    const s = scaleOf(env, k);
    const h = handleOf(env, s.name);
    const isCur = k === st.current;
    const rep = isCur ? out : repForScale(env, out, st.current, s, ops);
    const isDefault = rec ? rec.isDefault : isCur && !hasDefault;
    const rr = recordRawOf(env, rep, h, isDefault, rec);
    if (!rr) continue;
    if (rec && rec.type === rr.type) {
      const oldBlock = rec.kind === 'dim' ? (dimFields({ ...rec, body: bodyOf(rawNow(env, ops, rec)) })?.block ?? '') : '';
      rewriteRecordOps(env.doc, rec, rr.raw, ops);
      // 복사본의 레코드(원본의 블록을 가리키던 것)는 원본 블록의 참조로 세지 않는다
      if (rec.kind === 'dim') moveDimBlockRef(env, release ? oldBlock : '', (rep as DimensionEntity).block, keep, ops);
      const nr = parseRecord({ ...rec.obj, raw: rr.raw }, rec.key);
      if (nr) {
        byScale.set(k, nr);
        records[records.indexOf(rec)] = nr;
      }
      continue;
    }
    if (rec) {
      removeRecordOps(env.doc, chain.scales, rec, ops);
      if (rec.kind === 'dim' && release) moveDimBlockRef(env, dimFields({ ...rec, body: bodyOf(rawNow(env, ops, rec)) })?.block ?? '', '', keep, ops);
      records.splice(records.indexOf(rec), 1);
    }
    const o = addRecordOps(env.doc, chain.scales, rr.type, rr.raw, env.alloc, ops);
    if (rep.type === 'DIMENSION') moveDimBlockRef(env, '', rep.block, keep, ops);
    const nr = parseRecord(o, '');
    if (nr) {
      byScale.set(k, nr);
      records.push(nr);
    }
  }
  if (out.type === 'HATCH' && views) syncHatchViewsOps(env.doc, out, env.alloc, ops);
  return { entity: markPart(out), st: { ...st, records, byScale, own: false } };
}

function bodyOf(raw: readonly RawTag[]): RawTag[] {
  const i = raw.findIndex((t) => t.code === 340);
  return raw.slice(i + 1);
}

/** 레코드가 없는 축척이 있는 치수·해치·다중 지시선이면 먼저 레코드를 만든다(아니면 그대로). 해치의 뷰포트별 모음은 부르는 쪽이 맞춘다 */
function ensurePartRecords(env: EditEnv, e: Entity, st: AnnoState, ops: EditOp[]): { entity: Entity; st: AnnoState } {
  if (!isPartKind(e)) return { entity: e, st };
  return buildPartRecords(env, e, st, false, ops, true, false);
}

/** 예전 빌드의 자체 기록(OPENCAD_ANNOSCALE)을 가진 치수·해치·다중 지시선을 AutoCAD 레코드로(도면을 열 때) */
export function upgradeOwnRecords(env: EditEnv, e: Entity): Edited {
  const ops: EditOp[] = [];
  if (!isPartKind(e) || !ownRecord(e.xdata)) return { entity: e, ops };
  const st = annoState(env.doc, e, env.idx);
  if (!st || st.foreign) return { entity: e, ops };
  const r = buildPartRecords(env, e, st, false, ops);
  return { entity: r.entity, ops };
}

/** 축척 k 레코드의 치수 표현. 그 블록이 없으면 다시 그리고 레코드의 블록을 고친다 */
function dimAtRecord(env: EditEnv, d: DimensionEntity, rec: ContextRecord, factor: number, ops: EditOp[]): DimensionEntity {
  const f = dimFields({ ...rec, body: bodyOf(rawNow(env, ops, rec)) });
  const key = f?.block ? tableKey(f.block) : '';
  const has = !!key && (!!env.doc.blocks.get(key)?.entities.length || ops.some((o) => o.kind === 'blockDef' && o.key === key && !!o.after));
  if (f && has) {
    let out: DimensionEntity = { ...d, block: f.block, textMid: { x: f.textPos.x, y: f.textPos.y, z: d.textMid.z }, textRotation: f.textRotation };
    out.dimType = f.textDefault ? d.dimType & ~0x80 : d.dimType | 0x80;
    if (f.points?.length) out = withDimPoints(out, rec.type, f.points);
    out.overrides = { ...(d.overrides ?? {}), 40: factor };
    return out;
  }
  const g = regenerateDimension(env, d, factor, ops);
  const rr = recordRawOf(env, g, upper(rec.scale), rec.isDefault, rec);
  if (rr) {
    rewriteRecordOps(env.doc, rec, rr.raw, ops);
    moveDimBlockRef(env, f?.block ?? '', g.block, [d.block], ops);
  }
  return g;
}

// ---------------------------------------------------------------------------
// 주석 켜기·끄기
// ---------------------------------------------------------------------------

/** 레코드 사슬을 만들고 객체(와 속성)에 지금 데이터로 축척 하나의 레코드를 쓴다 */
function writeFirstRecords(env: EditEnv, e: Entity, scaleName: string, ops: EditOp[]): Entity {
  const h = handleOf(env, scaleName);
  let out = e;
  const rr = recordRawOf(env, e, h, true);
  if (!rr) return e;
  const chain = ensureChain(env.doc, e, env.alloc, ops);
  if (chain.newXdict) out = { ...out, xdict: chain.newXdict };
  // 이미 있던 레코드(주석이 아니던 시절의 것)는 지운다
  for (const r of contextRecords(env.doc, e)) removeRecordOps(env.doc, chain.scales, r, ops);
  addRecordOps(env.doc, chain.scales, rr.type, rr.raw, env.alloc, ops);
  if (out.type === 'HATCH') syncHatchViewsOps(env.doc, out, env.alloc, ops);
  if (out.type === 'DIMENSION') moveDimBlockRef(env, '', out.block, [], ops);
  if (out.type === 'INSERT') {
    const ins = out as InsertEntity;
    out = {
      ...ins,
      attribs: ins.attribs.map((a) => {
        const ar = recordRawOf(env, a, h, true);
        if (!ar || a.mtext) return a;
        let aa: AttribEntity = { ...a, xdata: withAnnotativeFlag(a.xdata, false) };
        const ac = ensureChain(env.doc, a, env.alloc, ops);
        if (ac.newXdict) aa = { ...aa, xdict: ac.newXdict };
        for (const r of contextRecords(env.doc, a)) removeRecordOps(env.doc, ac.scales, r, ops);
        addRecordOps(env.doc, ac.scales, ar.type, ar.raw, env.alloc, ops);
        return aa;
      }),
    };
  }
  return out;
}

/**
 * 주석 표지는 있지만 레코드가 없는 객체(확장 사전을 떼어 낸 복사본 등)에 지금 데이터로 축척 하나의 레코드를 준다(크기는 그대로).
 */
export function adoptRecords(env: EditEnv, e: Entity, scaleName: string): Edited {
  const ops: EditOp[] = [];
  if (!usesRecords(e) || e.xdict) return { entity: e, ops };
  const s = scaleOf(env, scaleName);
  return { entity: writeFirstRecords(env, e, s.name, ops), ops };
}

/**
 * ANNOUPDATE가 주석이 아닌 문자를 주석 스타일대로 주석으로 바꿀 때의 크기 배율(119차, Autodesk ANNOUPDATE 도움말):
 * 문자 스타일에 고정 용지 높이가 있으면 그 높이(그려지는 높이 = 용지 높이 × 축척 배율 f), 0이면 크기 그대로(용지 높이 = 모형 높이 ÷ f).
 * 예전에는 makeAnnotative처럼 늘 지금 크기를 용지 크기로 보아 f배로 키웠다(1:50이면 50배).
 */
export function annoUpdateScale(doc: CadDocument, e: TextEntity | MTextEntity, f: number): number {
  const sh = doc.textStyles.get(tableKey(e.style))?.height ?? 0;
  return sh > 0 && e.height > 0 && f > 0 ? (sh * f) / e.height : 1;
}

/**
 * 주석으로: 지금 크기가 용지 크기가 되고 모형 크기는 그 축척의 배율만큼 커진다(상태 = 그 축척 하나).
 * 블록 참조는 주석 블록일 때만(새로 넣은 참조). 이미 주석이면 그대로.
 * opt.k: TEXT·MTEXT·다중 지시선·해치의 크기 배율을 따로 준다(ANNOUPDATE — annoUpdateScale, MATCHPROP — 120차, 해치는 121차)
 */
export function makeAnnotative(env: EditEnv, e: Entity, scaleName: string, opt: { creating?: boolean; k?: number } = {}): Edited {
  const ops: EditOp[] = [];
  const st = annoState(env.doc, e, env.idx);
  // 이미 주석이면 그대로(표지만 있고 레코드가 하나도 없는 것 — 새 주석 블록 참조 등 — 은 레코드를 만든다)
  if (st && (!st.foreign || hasRecordEntries(env.doc, e))) return { entity: e, ops };
  const s = scaleOf(env, scaleName);
  const f = factorOf(s);
  const name = s.name;
  switch (e.type) {
    case 'TEXT':
    case 'MTEXT': {
      // 새로 만든 여러 줄 문자의 폭은 모형에서 그린 사각형이므로 높이만 키운다
      const sc: Entity = opt.creating && e.type === 'MTEXT' ? { ...e, height: e.height * f } : scaledInPlace(e, opt.k ?? f);
      const out = writeFirstRecords(env, { ...sc, xdata: withAnnotativeFlag(sc.xdata, true) }, name, ops);
      return { entity: out, ops };
    }
    case 'INSERT': {
      if (!blockAnnotative(env.doc, e.block)) return { entity: e, ops };
      const out = writeFirstRecords(env, scaledInPlace(e, f), name, ops);
      return { entity: out, ops };
    }
    case 'DIMENSION': {
      const out = markPart(regenerateDimension(env, e, f, ops));
      // 도면에 있던 치수(특성 팔레트·MATCHPROP)가 쓰던 그림 블록은 다른 치수·레코드가 쓰지 않으면 지운다(120차 — 쓰이지 않는 *D가 남았다).
      // 새로 만드는 치수(creating)의 블록은 아직 문서에 없거나 복사한 원본과 함께 쓸 수 있어 두고, 확정 고리가 따로 뺀다
      if (!opt.creating && out.block !== e.block) moveDimBlockRef(env, e.block, '', [out.block], ops);
      return { entity: writeFirstRecords(env, out, name, ops), ops };
    }
    case 'HATCH':
    case 'MULTILEADER': {
      const out = markPart(scaledInPlace(e, opt.k ?? f));
      return { entity: writeFirstRecords(env, out, name, ops), ops };
    }
    default:
      return { entity: e, ops };
  }
}

/**
 * 주석 아님: 용지 크기로 돌아가고 레코드·자체 기록을 지운다(TEXT·MTEXT는 `{1, 0}`으로 남긴다).
 * opt.regen이 거짓이면 치수 그림을 다시 그리지 않는다(재지정 그대로 — 부르는 쪽이 다시 그린다: MATCHPROP, 120차)
 */
export function makeNonAnnotative(env: EditEnv, e: Entity, opt: { regen?: boolean } = {}): Edited {
  const ops: EditOp[] = [];
  const st = annoState(env.doc, e, env.idx);
  if (!st || st.foreign) return { entity: e, ops };
  const k = 1 / env.idx.factor(st.current);
  const chain = contextChain(env.doc, e);
  if (chain.scales) {
    for (const r of st.records) {
      removeRecordOps(env.doc, chain.scales, r, ops);
      if (r.kind === 'dim') moveDimBlockRef(env, dimFields(r)?.block ?? '', '', e.type === 'DIMENSION' ? [e.block] : [], ops);
    }
  }
  if (e.type === 'HATCH') removeViewCollectionOps(env.doc, e, ops);
  let out: Entity = e;
  switch (e.type) {
    case 'TEXT':
    case 'MTEXT':
      out = { ...scaledInPlace(e, k), xdata: withAnnotativeFlag(e.xdata, false) };
      break;
    case 'INSERT':
      // 주석 블록의 참조는 블록을 따른다: 레코드만 지우고 크기는 그대로
      out = e;
      for (const a of (e as InsertEntity).attribs) {
        const ac = contextChain(env.doc, a);
        if (ac.scales) for (const r of contextRecords(env.doc, a)) removeRecordOps(env.doc, ac.scales, r, ops);
      }
      break;
    case 'DIMENSION': {
      const d = opt.regen === false ? e : regenerateDimension(env, e, null, ops);
      out = { ...d, xdata: withOwnRecord(annotativeFlag(e.xdata) === undefined ? d.xdata : withAnnotativeFlag(d.xdata, false), null) };
      break;
    }
    case 'HATCH': {
      const sc = scaledInPlace(e, k);
      out = { ...sc, xdata: withOwnRecord(annotativeFlag(e.xdata) === undefined ? sc.xdata : withAnnotativeFlag(sc.xdata, false), null) };
      break;
    }
    case 'MULTILEADER': {
      const sc = scaledInPlace(e, k);
      out = { ...sc, props: { ...(sc.props ?? {}), 293: 0 }, xdata: withOwnRecord(annotativeFlag(e.xdata) === undefined ? sc.xdata : withAnnotativeFlag(sc.xdata, false), null) };
      break;
    }
  }
  return { entity: out, ops };
}

// ---------------------------------------------------------------------------
// 축척 추가·삭제
// ---------------------------------------------------------------------------

/** 객체에 축척들을 더한다(새 표현은 지금 보이는 표현의 자리에서 시작) */
export function addScales(env: EditEnv, e: Entity, names: readonly string[]): Edited {
  const ops: EditOp[] = [];
  const st0 = annoState(env.doc, e, env.idx);
  if (!st0 || st0.foreign) return { entity: e, ops };
  const todo = names.map((n) => scaleOf(env, n)).filter((s) => !st0.byScale.has(s.name.toUpperCase()));
  if (!todo.length) return { entity: e, ops };
  if (isPartKind(e)) {
    const { entity, st } = ensurePartRecords(env, e, st0, ops);
    let out = entity;
    const chain = ensureChain(env.doc, out, env.alloc, ops);
    if (chain.newXdict) out = { ...out, xdict: chain.newXdict };
    for (const s of todo) {
      const rep = repForScale(env, out, st.current, s, ops);
      const rr = recordRawOf(env, rep, handleOf(env, s.name), false)!;
      addRecordOps(env.doc, chain.scales, rr.type, rr.raw, env.alloc, ops);
      if (rep.type === 'DIMENSION') moveDimBlockRef(env, '', rep.block, [], ops);
    }
    if (out.type === 'HATCH') syncHatchViewsOps(env.doc, out, env.alloc, ops);
    return { entity: markPart(out), ops };
  }
  const st = st0;
  if (usesRecords(e) && st.records.length) {
    let out = e;
    const chain = ensureChain(env.doc, e, env.alloc, ops);
    if (chain.newXdict) out = { ...out, xdict: chain.newXdict };
    const fCur = env.idx.factor(st.current);
    for (const s of todo) {
      const k = factorOf(s) / fCur;
      const rep = scaledInPlace(e, k);
      const rr = recordRawOf(env, rep, handleOf(env, s.name), false)!;
      addRecordOps(env.doc, chain.scales, rr.type, rr.raw, env.alloc, ops);
      if (rep.type === 'INSERT') {
        const attribs = (rep as InsertEntity).attribs;
        const own = (out as InsertEntity).attribs;
        const next = own.map((a, i) => {
          const ra = attribs[i]!;
          const ar = recordRawOf(env, ra, handleOf(env, s.name), false);
          if (!ar || a.mtext) return a;
          const ac = ensureChain(env.doc, a, env.alloc, ops);
          addRecordOps(env.doc, ac.scales, ar.type, ar.raw, env.alloc, ops);
          return ac.newXdict ? { ...a, xdict: ac.newXdict } : a;
        });
        out = { ...(out as InsertEntity), attribs: next };
      }
    }
    return { entity: out, ops };
  }
  // 자체 기록(예전 빌드)
  const existing = ownRecord(e.xdata);
  const curName = env.idx.name(st.current)?.name ?? st.current;
  const eq = (a: string) => (b: string) => a.toUpperCase() === b.toUpperCase();
  const scales = [...(existing?.scales ?? [])];
  if (!st.records.length && !scales.some(eq(curName))) scales.unshift(curName);
  for (const s of todo) if (!scales.some(eq(s.name))) scales.push(s.name);
  return { entity: { ...e, xdata: withOwnRecord(e.xdata, { current: curName, scales }) }, ops };
}

/** 보이는 축척을 바꾼다(상태 st, 레코드가 모두 있는 치수·해치·다중 지시선): 객체 데이터 = 그 레코드의 표현 */
function switchPart(env: EditEnv, e: Entity, st: AnnoState, k: string, ops: EditOp[]): Entity {
  const rec = st.byScale.get(k);
  if (!rec) return e;
  let out: Entity = e;
  switch (e.type) {
    case 'DIMENSION':
      out = dimAtRecord(env, e, rec, env.idx.factor(k), ops);
      break;
    case 'HATCH': {
      const f = hatchFields({ ...rec, body: bodyOf(rawNow(env, ops, rec)) });
      if (f && !e.solid) out = { ...e, patternLines: f.lines };
      else if (!e.solid && e.patternLines.length) out = { ...e, patternLines: scaleLines(e.patternLines, env.idx.factor(k) / env.idx.factor(st.current)) };
      break;
    }
    case 'MULTILEADER': {
      const c = mleaderFields({ ...rec, body: bodyOf(rawNow(env, ops, rec)) });
      out = c ? withContext(e, c) : scaleMLeader(e, env.idx.factor(k) / env.idx.factor(st.current));
      break;
    }
  }
  for (const r of st.records) {
    const want = env.idx.handle(r.scale)?.name.toUpperCase() === k;
    if (r.isDefault !== want) rewriteRecordOps(env.doc, r, retagRecord(rawNow(env, ops, r), want), ops);
  }
  return out;
}

/** 보이는 축척을 바꾼다: 객체 데이터 = 그 축척의 표현, 그 레코드가 기본 */
export function switchScale(env: EditEnv, e: Entity, name: string): Edited {
  const ops: EditOp[] = [];
  const st0 = annoState(env.doc, e, env.idx);
  const k = name.toUpperCase();
  if (!st0 || st0.foreign || !st0.byScale.has(k) || st0.current === k) return { entity: e, ops };
  if (isPartKind(e)) {
    const { entity, st } = ensurePartRecords(env, e, st0, ops);
    const out = switchPart(env, entity, st, k, ops);
    // 해치의 뷰포트별 모음도 기본 표지를 따른다
    if (out.type === 'HATCH') syncHatchViewsOps(env.doc, out, env.alloc, ops);
    return { entity: out, ops };
  }
  const st = st0;
  let out = representation(env.doc, e, st, k, env.idx).entity;
  for (const r of st.records) {
    const nm = env.idx.handle(r.scale)?.name.toUpperCase();
    const want = nm === k;
    if (r.isDefault !== want) rewriteRecordOps(env.doc, r, retagRecord(r.raw, want), ops);
  }
  // 속성 레코드의 기본 표지도 옮긴다
  if (out.type === 'INSERT') {
    for (const a of (e as InsertEntity).attribs) {
      for (const r of contextRecords(env.doc, a)) {
        const want = env.idx.handle(r.scale)?.name.toUpperCase() === k;
        if (r.isDefault !== want) rewriteRecordOps(env.doc, r, retagRecord(r.raw, want), ops);
      }
    }
  }
  const own = ownRecord(e.xdata);
  if (own) out = { ...out, xdata: withOwnRecord(out.xdata, { ...own, current: env.idx.name(k)?.name ?? k }) };
  return { entity: out, ops };
}

/** 객체에서 축척들을 지운다. 축척은 하나 이상 남는다. 보이는 축척을 지우면 남은 첫 축척을 보인다 */
export function removeScales(env: EditEnv, e: Entity, names: readonly string[]): Edited & { kept: boolean } {
  const st0 = annoState(env.doc, e, env.idx);
  if (!st0 || st0.foreign) return { entity: e, ops: [], kept: false };
  const drop = new Set(names.map((n) => n.toUpperCase()).filter((k) => st0.byScale.has(k)));
  if (!drop.size) return { entity: e, ops: [], kept: false };
  const remain = st0.scales.filter((k) => !drop.has(k));
  let kept = false;
  if (!remain.length) {
    // 마지막 하나는 남긴다(보이는 축척)
    drop.delete(st0.current);
    remain.push(st0.current);
    kept = true;
    if (!drop.size) return { entity: e, ops: [], kept };
  }
  const ops: EditOp[] = [];
  if (isPartKind(e)) {
    const r = ensurePartRecords(env, e, st0, ops);
    let entity = r.entity;
    const st = r.st;
    if (drop.has(st.current)) entity = switchPart(env, entity, st, remain[0]!, ops);
    const chain = contextChain(env.doc, entity);
    const scalesDict = chain.scales ?? (entity.xdict ? pendingScales(env, entity, ops) : null);
    for (const rec of st.records) {
      const nm = env.idx.handle(rec.scale)?.name.toUpperCase();
      if (!nm || !drop.has(nm) || !scalesDict) continue;
      removeRecordOps(env.doc, scalesDict, rec, ops);
      if (rec.kind === 'dim') moveDimBlockRef(env, dimFields({ ...rec, body: bodyOf(rawNow(env, ops, rec)) })?.block ?? '', '', entity.type === 'DIMENSION' ? [entity.block] : [], ops);
    }
    if (entity.type === 'HATCH') syncHatchViewsOps(env.doc, entity, env.alloc, ops);
    return { entity, ops, kept };
  }
  const st = st0;
  let entity = e;
  if (drop.has(st.current)) {
    const sw = switchScale(env, e, remain[0]!);
    entity = sw.entity;
    ops.push(...sw.ops);
  }
  const chain = contextChain(env.doc, e);
  for (const r of st.records) {
    const nm = env.idx.handle(r.scale)?.name.toUpperCase();
    if (nm && drop.has(nm) && chain.scales) removeRecordOps(env.doc, chain.scales, r, ops);
  }
  if (entity.type === 'INSERT') {
    for (const a of (entity as InsertEntity).attribs) {
      const ac = contextChain(env.doc, a);
      if (!ac.scales) continue;
      for (const r of contextRecords(env.doc, a)) {
        const nm = env.idx.handle(r.scale)?.name.toUpperCase();
        if (nm && drop.has(nm)) removeRecordOps(env.doc, ac.scales, r, ops);
      }
    }
  }
  const own = ownRecord(entity.xdata);
  if (own) {
    const scales = own.scales.filter((n) => !drop.has(n.toUpperCase()));
    const cur = scales.find((n) => n.toUpperCase() === own.current.toUpperCase()) ?? scales[0];
    entity = { ...entity, xdata: withOwnRecord(entity.xdata, scales.length ? { current: cur!, scales } : null) };
  }
  return { entity, ops, kept };
}

/** 같은 변경에서 만든 축척 사전(확장 사전 → 관리자 → 축척 사전) */
function pendingScales(env: EditEnv, e: Entity, ops: EditOp[]): DictionaryObject | null {
  const xd = pendingObject<DictionaryObject>(env.doc, ops, e.xdict!);
  const mh = xd ? [...xd.entries].find(([k]) => k.toUpperCase() === 'ACDBCONTEXTDATAMANAGER')?.[1] : undefined;
  const mg = mh ? pendingObject<DictionaryObject>(env.doc, ops, mh) : null;
  const sh = mg ? [...mg.entries].find(([k]) => k.toUpperCase() === 'ACDB_ANNOTATIONSCALES')?.[1] : undefined;
  return sh ? pendingObject<DictionaryObject>(env.doc, ops, sh) : null;
}

// ---------------------------------------------------------------------------
// 위치 재설정(ANNORESET)·다른 편집 따라가기·복사본
// ---------------------------------------------------------------------------

/** 모든 축척 표현의 위치를 지금 보이는 표현의 위치로(크기는 축척마다). 치수·해치·다중 지시선은 모든 레코드를 지금 객체에서 다시 만든다 */
export function resetScales(env: EditEnv, e: Entity): Edited {
  const ops: EditOp[] = [];
  const st = annoState(env.doc, e, env.idx);
  if (!st || st.foreign || !usesRecords(e)) return { entity: e, ops };
  if (isPartKind(e)) {
    const r = buildPartRecords(env, e, st, true, ops);
    return { entity: r.entity, ops };
  }
  const fCur = env.idx.factor(st.current);
  for (const r of st.records) {
    const s = env.idx.handle(r.scale);
    if (!s) continue;
    const rep = scaledInPlace(e, factorOf(s) / fCur);
    const rr = recordRawOf(env, rep, upper(r.scale), r.isDefault);
    if (rr) rewriteRecordOps(env.doc, r, rr.raw, ops);
    if (rep.type === 'INSERT') attribRecords(env, rep as InsertEntity, s.name.toUpperCase(), r.isDefault, ops);
  }
  return { entity: e, ops };
}

/** 블록 참조 표현 rep의 속성 데이터로 그 축척의 속성 레코드를 고쳐 쓴다 */
function attribRecords(env: EditEnv, rep: InsertEntity, name: string, isDefault: boolean, ops: EditOp[]): void {
  for (const a of rep.attribs) {
    if (!a.xdict || a.mtext) continue;
    for (const r of contextRecords(env.doc, a)) {
      if (env.idx.handle(r.scale)?.name.toUpperCase() !== name) continue;
      const rr = recordRawOf(env, a, upper(r.scale), isDefault);
      if (rr) rewriteRecordOps(env.doc, r, rr.raw, ops);
    }
  }
}

/** 두 상태 사이의 닮음 변환(문자·여러 줄 문자·블록 참조). 알 수 없으면 null */
export function similarityBetween(a: Entity, b: Entity): Similarity | null {
  if (a.type !== b.type) return null;
  switch (a.type) {
    case 'TEXT':
    case 'ATTRIB': {
      const t = b as TextEntity;
      if (!(a.height > 0)) return null;
      return { from: a.insert, to: t.insert, rot: t.rotation - a.rotation, k: t.height / a.height };
    }
    case 'MTEXT': {
      const m = b as MTextEntity;
      const ang = (x: MTextEntity) => (x.direction && Math.hypot(x.direction.x, x.direction.y) > 1e-12 ? Math.atan2(x.direction.y, x.direction.x) : x.rotation);
      if (!(a.height > 0)) return null;
      return { from: a.insert, to: m.insert, rot: ang(m) - ang(a), k: m.height / a.height };
    }
    case 'INSERT': {
      const i = b as InsertEntity;
      if (Math.abs(a.scale.x) < 1e-12) return null;
      return { from: a.insert, to: i.insert, rot: i.rotation - a.rotation, k: Math.abs(i.scale.x / a.scale.x) };
    }
    default:
      return null;
  }
}

function moveTextRecord(f: TextFields, s: Similarity): TextFields {
  return { ...f, insert: simApply(s, f.insert), align: f.align.x || f.align.y ? simApply(s, f.align) : f.align, rotation: f.rotation + s.rot };
}

/** 모양과 무관한 공통 특성(도면층·색·선종류 …) */
const COMMON_KEYS = new Set(['handle', 'owner', 'layer', 'color', 'linetype', 'lineweight', 'ltscale', 'transparency', 'invisible', 'xdata', 'xdict', 'reactors', 'plotStyle', 'material', 'hyperlink', 'dwgRaw', 'graphics', 'paperSpace']);

/** 공통 특성만 다른지(그러면 축척 표현은 그대로다) */
function sameShape(a: Entity, b: Entity): boolean {
  if (a === b) return true;
  const key = (e: Entity) =>
    JSON.stringify(e, function (this: unknown, k: string, v: unknown) {
      return this === e && COMMON_KEYS.has(k) ? undefined : v;
    });
  return key(a) === key(b);
}

/**
 * 다른 편집(이동·회전·축척·특성)이 객체를 before → after로 바꾸었을 때 레코드를 따라가게 한다.
 * TEXT·MTEXT·블록 참조: 보이는 축척의 레코드는 after의 데이터로, 다른 축척은 before → after의 닮음 변환으로 옮긴다.
 * 치수·해치·다중 지시선: 모양이 바뀌었으면 모든 축척의 레코드를 after에서 다시 만든다(치수는 축척마다 다시 그린 그림,
 * 해치는 패턴 선 × 배율 비, 다중 지시선은 컨텍스트 자료 × 배율 비). 도면층·색처럼 모양과 무관한 특성만 바뀌면 그대로 둔다.
 * 돌려주는 객체는 after(주석 표지·확장 사전이 바뀌면 그것을 고친 것).
 */
export function followEdit(env: EditEnv, before: Entity, after: Entity): Edited {
  const ops: EditOp[] = [];
  const st = annoState(env.doc, before, env.idx);
  if (!st || st.foreign || before.type !== after.type) return { entity: after, ops };
  // 이미 이 모듈이 레코드를 다룬 객체(사전이 바뀌었으면)는 건드리지 않는다
  if (upper(before.xdict) !== upper(after.xdict)) return { entity: after, ops };
  if (isPartKind(after)) {
    if (sameShape(before, after)) return { entity: after, ops };
    const r = buildPartRecords(env, after, st, true, ops);
    return { entity: r.entity, ops };
  }
  if (simKind(after)) {
    const sim = similarityBetween(before, after);
    for (const r of st.records) {
      const nm = env.idx.handle(r.scale)?.name.toUpperCase();
      if (!nm) continue;
      if (nm === st.current) {
        const rr = recordRawOf(env, after, upper(r.scale), true);
        if (rr) rewriteRecordOps(env.doc, r, rr.raw, ops);
        continue;
      }
      if (!sim) continue;
      if (r.kind === 'text' || r.kind === 'attrib') {
        const f = textFields(r);
        if (f && !f.multiline) rewriteRecordOps(env.doc, r, textRecordRaw(classVersion(env.doc), false, upper(r.scale), moveTextRecord(f, sim), r.kind === 'attrib'), ops);
      } else if (r.kind === 'mtext') {
        const f = mtextFields(r);
        if (f) {
          const p = simApply(sim, f.insert);
          const c = Math.cos(sim.rot);
          const n = Math.sin(sim.rot);
          const d = f.direction;
          rewriteRecordOps(
            env.doc,
            r,
            mtextRecordRaw(classVersion(env.doc), false, upper(r.scale), {
              ...f,
              insert: { x: p.x, y: p.y, z: f.insert.z },
              direction: { x: c * d.x - n * d.y, y: n * d.x + c * d.y, z: d.z },
              width: f.width * sim.k,
              rectHeight: f.rectHeight * sim.k,
              extWidth: f.extWidth * sim.k,
              extHeight: f.extHeight * sim.k,
              columnWidth: f.columnWidth !== undefined ? f.columnWidth * sim.k : undefined,
              gutter: f.gutter !== undefined ? f.gutter * sim.k : undefined,
              columnHeights: f.columnHeights?.map((h) => h * sim.k),
            }),
            ops,
          );
        }
      } else if (r.kind === 'blkref') {
        const f = blkFields(r);
        if (f) {
          const p = simApply(sim, f.insert);
          rewriteRecordOps(env.doc, r, blkRecordRaw(classVersion(env.doc), false, upper(r.scale), { rotation: f.rotation + sim.rot, insert: { x: p.x, y: p.y, z: f.insert.z }, scale: { x: f.scale.x * sim.k, y: f.scale.y * sim.k, z: f.scale.z * sim.k } }), ops);
        }
      }
    }
    // 속성 레코드
    if (after.type === 'INSERT' && before.type === 'INSERT') {
      after.attribs.forEach((a, i) => {
        const b = before.attribs[i];
        if (!b || !a.xdict || a.mtext) return;
        for (const r of contextRecords(env.doc, b)) {
          const nm = env.idx.handle(r.scale)?.name.toUpperCase();
          if (nm === st.current) {
            const rr = recordRawOf(env, a, upper(r.scale), r.isDefault);
            if (rr) rewriteRecordOps(env.doc, r, rr.raw, ops);
          } else if (sim) {
            const f = textFields(r);
            if (f && !f.multiline) rewriteRecordOps(env.doc, r, textRecordRaw(classVersion(env.doc), r.isDefault, upper(r.scale), moveTextRecord(f, sim), true), ops);
          }
        }
      });
    }
    return { entity: after, ops };
  }
  return { entity: after, ops };
}

/** 주석이 아닌 블록 참조에 주석 속성(레코드를 다룰 수 있는 한 줄 속성)이 있는지 — 확정 고리가 먼저 거르는 값싼 검사 */
export function hasPlainAnnoAttribs(doc: CadDocument, e: Entity): e is InsertEntity {
  if (e.type !== 'INSERT' || !e.attribs.length) return false;
  if (!e.attribs.some((a) => !a.mtext && (a.xdict || annotativeFlag(a.xdata) === true))) return false;
  return !blockAnnotative(doc, e.block) && annotativeFlag(e.xdata) !== true;
}

/**
 * 주석이 아닌 블록 참조의 주석 속성(119차, attrib.ts). 주석 블록의 참조는 블록을 따른다(followEdit·writeFirstRecords).
 * - 레코드가 없는 주석 속성(새로 넣은 참조·복사본·동기화로 새로 생긴 속성): 지금 데이터(크기 그대로)로 축척 scaleName의 레코드를 준다.
 * - 자기 레코드가 있는 속성: 편집(이동·회전·축척·동기화)을 따라 보이는 축척의 레코드는 after의 데이터로, 다른 축척은
 *   before → after의 닮음 변환으로 옮긴다. before는 같은 핸들의 속성. 자리·높이·회전·자리맞추기가 같으면 그대로.
 */
export function followPlainAttribs(env: EditEnv, before: InsertEntity | null, after: InsertEntity, scaleName: string | undefined): Edited {
  const ops: EditOp[] = [];
  let list: AttribEntity[] | null = null;
  const ver = classVersion(env.doc);
  after.attribs.forEach((a, i) => {
    if (a.mtext) return;
    // 다른 객체의 사전을 가리키는 속성(예전 빌드가 속성 정의의 사전을 함께 가리키게 저장한 것)은 건드리지 않는다
    if (a.xdict && upper(dictOf(env.doc, a.xdict)?.owner) !== upper(a.handle)) return;
    const st = attAnno(env.doc, a, env.idx);
    if (!st.annotative) return;
    if (!st.records.length) {
      const s = scaleName ? env.idx.name(scaleName) : undefined;
      if (!s?.handle) return;
      const ac = ensureChain(env.doc, a, env.alloc, ops);
      addRecordOps(env.doc, ac.scales, CLASS_ATTRIB, textRecordRaw(ver, true, upper(s.handle), textFieldsOf(a), true), env.alloc, ops);
      if (ac.newXdict) {
        list ??= after.attribs.slice();
        list[i] = { ...a, xdict: ac.newXdict };
      }
      return;
    }
    const b = before?.attribs.find((x) => x.handle === a.handle);
    if (!b || b === a || upper(b.xdict) !== upper(a.xdict)) return;
    const fa = textFieldsOf(a);
    const fb = textFieldsOf(b);
    if (a.height === b.height && JSON.stringify(fa) === JSON.stringify(fb)) return;
    const cur = st.records.find((r) => r.isDefault) ?? st.records[0]!;
    const sim = similarityBetween(b, a);
    for (const r of st.records) {
      if (r === cur) {
        rewriteRecordOps(env.doc, r, textRecordRaw(ver, r.isDefault, upper(r.scale), fa, true), ops);
        continue;
      }
      const f = sim ? textFields(r) : null;
      if (sim && f && !f.multiline) rewriteRecordOps(env.doc, r, textRecordRaw(ver, r.isDefault, upper(r.scale), moveTextRecord(f, sim), true), ops);
    }
  });
  return { entity: list ? { ...after, attribs: list } : after, ops };
}

/**
 * 복사본(확장 사전이 다른 객체의 것을 가리키는 새 객체)에 자기 사전과 레코드를 준다.
 * 레코드는 원본 → 복사본의 닮음 변환으로 옮긴다. 원본을 모르면(지워졌으면) 그대로 복제한다.
 */
export function cloneRecordsForCopy(env: EditEnv, copy: Entity, original: Entity | undefined): Edited {
  const ops: EditOp[] = [];
  const xd = dictOf(env.doc, copy.xdict);
  if (!xd || upper(xd.owner) === upper(copy.handle)) return { entity: copy, ops };
  const src = original ?? (env.doc.entityIndex.get(upper(xd.owner)) as Entity | undefined);
  if (isPartKind(copy)) {
    // 치수·해치·다중 지시선: 원본의 축척 목록·보이는 축척으로 복사본의 레코드를 복사본에서 다시 만든다(치수는 축척마다 새 그림)
    const st = annoState(env.doc, copy, env.idx);
    const made: GenericObject[] = [];
    const out = cloneChain(env, copy, xd, null, ops, made);
    if (!st || st.foreign) return { entity: out, ops };
    const records = made.map((o) => parseRecord(o, '')).filter((r): r is ContextRecord => !!r);
    const byScale = new Map<string, ContextRecord | null>();
    for (const k of st.scales) byScale.set(k, records.find((r) => env.idx.handle(r.scale)?.name.toUpperCase() === k) ?? null);
    const r = buildPartRecords(env, out, { ...st, records, byScale }, true, ops, false);
    return { entity: r.entity, ops };
  }
  const sim = src ? similarityBetween(src, copy) : null;
  const out = cloneChain(env, copy, xd, sim, ops);
  if (out.type === 'INSERT') {
    const ins = out as InsertEntity;
    out.attribs = ins.attribs.map((a, i) => {
      const ad = dictOf(env.doc, a.xdict);
      if (!ad || upper(ad.owner) === upper(a.handle)) return a;
      const sa = src?.type === 'INSERT' ? (src as InsertEntity).attribs[i] : undefined;
      return cloneChain(env, a, ad, sa ? similarityBetween(sa, a) ?? sim : sim, ops);
    });
  }
  return { entity: out, ops };
}

function cloneChain<T extends Entity>(env: EditEnv, e: T, xd: NonNullable<ReturnType<typeof dictOf>>, sim: Similarity | null, ops: EditOp[], made?: GenericObject[]): T {
  const doc = env.doc;
  const xh = env.alloc();
  const entries: [string, string][] = [];
  for (const [k, h] of xd.entries) {
    // 관리자 밖 항목(AutoCAD 필드 ACAD_FIELD 사전 등)은 원본이 쥔 객체라 잇지 않는다(688차 — 전에는 원본과 같은 핸들을 가리켜 두 객체가 한
    // 필드를 함께 쥐었다). 주석 아닌 복사(`prepareNew` — 확장 사전을 지움)·붙여넣기(`adoptClipRecords`)처럼 새 사전에는 주석 관리자만
    if (k.toUpperCase() !== 'ACDBCONTEXTDATAMANAGER') continue;
    const mgr = dictOf(doc, h);
    if (!mgr) continue;
    const mh = env.alloc();
    const mEntries: [string, string][] = [];
    for (const [k2, h2] of mgr.entries) {
      const sc = dictOf(doc, h2);
      if (!sc || k2.toUpperCase() !== 'ACDB_ANNOTATIONSCALES') continue;
      const sh = env.alloc();
      const sEntries: [string, string][] = [];
      for (const [k3, h3] of sc.entries) {
        const o = pendingObject(doc, ops, h3);
        if (!o) continue;
        const rh = env.alloc();
        let raw = (o as { raw?: ContextRecord['raw'] }).raw;
        const rec = raw ? parseRecord(o as GenericObject) : null;
        if (rec && sim) raw = movedRaw(env, rec, sim) ?? raw;
        const copyObj = changed(o, { handle: rh, owner: sh, reactors: [sh], raw } as never);
        ops.push({ kind: 'object', key: rh, before: null, after: copyObj });
        made?.push(copyObj as GenericObject);
        sEntries.push([k3, rh]);
      }
      ops.push({ kind: 'object', key: sh, before: null, after: newDict(sh, mh, sEntries) });
      mEntries.push([k2, sh]);
    }
    ops.push({ kind: 'object', key: mh, before: null, after: newDict(mh, xh, mEntries) });
    entries.push([k, mh]);
  }
  ops.push({ kind: 'object', key: xh, before: null, after: { type: 'DICTIONARY', handle: xh, owner: upper(e.handle), entries: new Map(entries), hardOwner: xd.hardOwner, cloning: xd.cloning } });
  return { ...e, xdict: xh };
}

/** 레코드를 닮음 변환으로 옮긴 원시 태그(모르는 종류면 null) */
function movedRaw(env: EditEnv, r: ContextRecord, s: Similarity): ContextRecord['raw'] | null {
  const ver = classVersion(env.doc);
  if (r.kind === 'text' || r.kind === 'attrib') {
    const f = textFields(r);
    return f && !f.multiline ? textRecordRaw(ver, r.isDefault, r.scale, moveTextRecord(f, s), r.kind === 'attrib') : null;
  }
  if (r.kind === 'blkref') {
    const f = blkFields(r);
    if (!f) return null;
    const p = simApply(s, f.insert);
    return blkRecordRaw(ver, r.isDefault, r.scale, { rotation: f.rotation + s.rot, insert: { x: p.x, y: p.y, z: f.insert.z }, scale: { x: f.scale.x * s.k, y: f.scale.y * s.k, z: f.scale.z * s.k } });
  }
  if (r.kind === 'mtext') {
    const f = mtextFields(r);
    if (!f) return null;
    const p = simApply(s, f.insert);
    const c = Math.cos(s.rot);
    const n = Math.sin(s.rot);
    const d = f.direction;
    return mtextRecordRaw(ver, r.isDefault, r.scale, {
      ...f,
      insert: { x: p.x, y: p.y, z: f.insert.z },
      direction: { x: c * d.x - n * d.y, y: n * d.x + c * d.y, z: d.z },
      width: f.width * s.k,
      rectHeight: f.rectHeight * s.k,
      extWidth: f.extWidth * s.k,
      extHeight: f.extHeight * s.k,
      columnWidth: f.columnWidth !== undefined ? f.columnWidth * s.k : undefined,
      gutter: f.gutter !== undefined ? f.gutter * s.k : undefined,
      columnHeights: f.columnHeights?.map((h) => h * s.k),
    });
  }
  return null;
}

// ---------------------------------------------------------------------------
// 클립보드가 복사한 때 담은 레코드(687차)
// ---------------------------------------------------------------------------

/** 클립보드가 복사한 때 적어 둔 축척 표현 레코드 하나(축척은 이름 — 붙일 도면의 축척 핸들로 바꾼다) */
export interface ClipRecord {
  /** 축척 이름 */
  readonly scale: string;
  /** 레코드 객체 종류 */
  readonly type: string;
  readonly raw: readonly RawTag[];
}

/**
 * 복사할 때(COPYCLIP·CUTCLIP·COPYBASE) 문자(TEXT·MTEXT)의 축척 표현 레코드 사본 — 축척마다 옮긴 자리까지(687차: AutoCAD 클립보드는
 * 「It retains all relevant object information」, 축척 표현의 자리는 「The location of each scale representation … can be adjusted using grips」).
 * 문자가 아니거나 옮길 수 없는 레코드가 있으면 null(부르는 쪽은 옛 길 — 지금 표현 이름 + 축척 이름).
 */
export function clipRecordsOf(doc: CadDocument, e: Entity, idx: ScaleIndex): ClipRecord[] | null {
  if (e.type !== 'TEXT' && e.type !== 'MTEXT') return null;
  const st = annoState(doc, e, idx);
  if (!st || st.foreign || st.own) return null;
  const out: ClipRecord[] = [];
  for (const k of st.scales) {
    const r = st.byScale.get(k);
    const s = r ? idx.handle(r.scale) : undefined;
    if (!r || !s || (r.kind === 'text' ? !textFields(r) : r.kind === 'mtext' ? !mtextFields(r) : true)) return null;
    out.push({ scale: s.name, type: r.obj.type, raw: r.raw.map((t) => ({ ...t })) });
  }
  return out.length ? out : null;
}

/**
 * 붙여 넣은 문자(확장 사전 없는 사본)에 클립보드가 복사한 때 적어 둔 레코드를 모두 준다(687차): 축척 이름은 이 도면의 축척 핸들로, 자리는
 * 복사한 때 객체(from) → 사본(copy)의 닮음 변환으로 옮긴다(축척마다 옮긴 자리 그대로). 이 도면 목록에 없는 축척 이름·옮길 수 없는 레코드가
 * 있으면 사본 그대로(부르는 쪽은 옛 길). 축척 목록은 부르는 쪽이 먼저 맞춘다.
 */
export function adoptClipRecords(env: EditEnv, copy: Entity, from: Entity, recs: readonly ClipRecord[]): Edited {
  const ops: EditOp[] = [];
  const sim = similarityBetween(from, copy);
  if (!sim || copy.xdict || !usesRecords(copy) || !recs.length) return { entity: copy, ops };
  const made: { type: string; raw: RawTag[] }[] = [];
  for (const c of recs) {
    const h = env.idx.name(c.scale)?.handle;
    const i = c.raw.findIndex((t) => t.code === 340);
    if (!h || i < 0) return { entity: copy, ops };
    const raw = c.raw.map((t, j) => (j === i ? { ...t, value: upper(h) } : { ...t }));
    const r = parseRecord({ type: c.type, handle: '', raw } as unknown as GenericObject);
    const moved = r ? movedRaw(env, r, sim) : null;
    if (!moved) return { entity: copy, ops };
    made.push({ type: c.type, raw: moved });
  }
  const chain = ensureChain(env.doc, copy, env.alloc, ops);
  for (const m of made) addRecordOps(env.doc, chain.scales, m.type, m.raw, env.alloc, ops);
  return { entity: chain.newXdict ? { ...copy, xdict: chain.newXdict } : copy, ops };
}

// ---------------------------------------------------------------------------
// 새 객체
// ---------------------------------------------------------------------------

/**
 * 새로 만든 객체가 주석이 되어야 하는지: 주석 문자 스타일의 TEXT·MTEXT, 주석 블록의 참조, 주석 치수 스타일의 치수,
 * 주석 다중 지시선 스타일의 다중 지시선. 이미 주석 표지·자체 기록·확장 사전이 있으면(복사본 등) 아니다.
 */
export function wantsAnnotative(doc: CadDocument, e: Entity): boolean {
  if (e.xdict || annotativeFlag(e.xdata) !== undefined || ownRecord(e.xdata)) return false;
  switch (e.type) {
    case 'TEXT':
    case 'MTEXT':
      return textStyleAnnotative(doc, e.style);
    case 'INSERT':
      return blockAnnotative(doc, e.block);
    case 'DIMENSION':
      return dimStyleAnnotative(doc, e.dimStyle);
    case 'MULTILEADER':
      return mleaderStyleAnnotative(doc, e.styleHandle);
    default:
      return false;
  }
}

/** 상태 요약(특성 팔레트 등): 축척 이름과 보이는 축척 */
export function scaleNames(env: Pick<EditEnv, 'doc' | 'idx'>, e: Entity): { current: string; scales: string[] } | null {
  const st: AnnoState | null = annoState(env.doc, e, env.idx);
  if (!st || st.foreign) return null;
  const nm = (k: string) => env.idx.name(k)?.name ?? k;
  return { current: nm(st.current), scales: st.scales.map(nm) };
}

export type { Vec2 };
