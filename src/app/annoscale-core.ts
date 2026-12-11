/**
 * 주석 축척의 앱 쪽 일: 지금 보이는 주석 축척(모형 = CANNOSCALE, 뷰포트 안 = 그 뷰포트, 도면 공간 = 1:1), CANNOSCALE
 * 전환(ANNOAUTOSCALE 포함), 뷰포트 주석 축척 쓰기, 편집 고리(새 주석 객체·복사본·다른 편집 따라가기), 표시 다시 그리기.
 * 계산은 src/edit/annoscale(순수 함수), 명령은 annoscale.ts, 대화상자는 annoscale-ui.ts, 상태 막대는 annoscale-status.ts.
 */
import type { CadDocument, Entity, ViewportEntity, XRecordObject } from '../core/model';
import { MODEL_SPACE, tableKey } from '../core/model';
import { type EditOp, type Transaction, applyOps, isLayoutBlock } from '../edit/session';
import { copySourceOf } from '../edit/geom/query';
import { explodedFrom } from '../edit/geom/xannot';
import {
  type AnnoScale,
  type ClipRecord,
  type EditEnv,
  ScaleIndex,
  addScales,
  adoptClipRecords,
  adoptRecords,
  allVisible,
  allVisibleOps,
  annoState,
  annotativeFlag,
  blockAnnotative,
  cannoscaleName,
  changed,
  clipRecordsOf,
  cloneRecordsForCopy,
  currentScale,
  defaultScales,
  dictOf,
  dictVarOps,
  entryOf,
  findScale,
  ownRecord,
  followEdit,
  followPlainAttribs,
  hasPlainAnnoAttribs,
  isMetric,
  makeAnnotative,
  readScaleList,
  scaleListOps,
  setDictEntries,
  switchScale,
  upgradeOwnRecords,
  unitScale,
  upper,
  viewportAnnoScale,
  viewportSynced,
  wantsAnnotative,
} from '../edit/annoscale';
import type { App } from './app';
import { addHook } from './hooks';
import type { DocState } from './docstate';
import { loadPref, savePref } from './util2-ui';

// ---------------------------------------------------------------------------
// 이 브라우저에 저장하는 설정(어느 실물에도 도면 안 저장 자리가 없다)
// ---------------------------------------------------------------------------

const PREF_AUTOSCALE = 'opencad.annoautoscale';
const PREF_HIDEXREF = 'opencad.hidexrefscales';
const PREF_PERCENT = 'opencad.annoscalepercent';

/** ANNOAUTOSCALE(-4…4, 기본 -4 = 끔): 1 꺼짐·동결·잠긴 도면층 제외, 2 꺼짐·동결 제외, 3 잠김 제외, 4 모두 */
export function annoAutoscale(): number {
  const v = loadPref<number>(PREF_AUTOSCALE, -4);
  return Number.isInteger(v) && v >= -4 && v <= 4 && v !== 0 ? v : -4;
}

export function setAnnoAutoscale(v: number): void {
  savePref(PREF_AUTOSCALE, v);
}

/** 외부 참조 축척 숨기기(HIDEXREFSCALES, 기본 1) */
export function hideXrefScales(): boolean {
  return loadPref<number>(PREF_HIDEXREF, 1) !== 0;
}

export function setHideXrefScales(on: boolean): void {
  savePref(PREF_HIDEXREF, on ? 1 : 0);
}

/** 비율 축척 백분율로 보이기 */
export function percentScales(): boolean {
  return loadPref<number>(PREF_PERCENT, 0) === 1;
}

export function setPercentScales(on: boolean): void {
  savePref(PREF_PERCENT, on ? 1 : 0);
}

/** 이름이 _XREF(+숫자)로 끝나는 축척 */
export function isXrefScale(s: AnnoScale): boolean {
  return /_XREF\d*$/i.test(s.name);
}

/** 목록에 보일 축척(외부 참조 축척 숨기기 반영) */
export function listedScales(list: readonly AnnoScale[]): AnnoScale[] {
  return hideXrefScales() ? list.filter((s) => !isXrefScale(s)) : [...list];
}

// ---------------------------------------------------------------------------
// 편집 도우미
// ---------------------------------------------------------------------------

/** 이 모듈이 만든 변경(편집 고리가 다시 다루지 않는다) */
const ownTx = new WeakSet<Transaction>();
let groupSerial = 1_000_000_000;

/** 명령 취소 한 단계로 묶을 새 번호(명령 밖 — 상태 막대·대화상자) */
export function newGroup(): number {
  return ++groupSerial;
}

export function commitOwn(st: DocState, label: string, ops: EditOp[], group?: number): void {
  if (!ops.length) return;
  const tx: Transaction = { label, ops, group };
  ownTx.add(tx);
  st.session.commit(tx);
}

export function envFor(st: DocState): EditEnv {
  return { doc: st.doc, alloc: () => st.session.newHandle(), idx: new ScaleIndex(st.doc) };
}

/** 리스트가 없는 도면(R12, 새 ezdxf 도면)에 기본 리스트를 만든다(같은 명령 취소 단계). 도면의 리스트를 돌려준다 */
export function ensureScaleList(st: DocState, label: string, group: number): AnnoScale[] {
  const have = readScaleList(st.doc);
  if (have.length) return have;
  const r = scaleListOps(st.doc, defaultScales(isMetric(st.doc)), () => st.session.newHandle());
  commitOwn(st, label, r.ops, group);
  return readScaleList(st.doc);
}

/** 모형 CANNOSCALE 이름(리스트의 대소문자) */
export function currentScaleName(st: DocState): string {
  return currentScale(st.doc)?.name ?? cannoscaleName(st.doc);
}

/** 모형 공간 블록 키(블록 편집기 등은 제외) */
const MODEL = tableKey(MODEL_SPACE);

// ---------------------------------------------------------------------------
// 지금 보이는 주석 축척
// ---------------------------------------------------------------------------

export interface Shown {
  /** model: 모형 탭(CANNOSCALE), viewport: 배치 뷰포트 안(MSPACE), paper: 도면 공간(1:1), none: 열린 도면 없음·블록 편집기 */
  where: 'model' | 'viewport' | 'paper' | 'none';
  scale: AnnoScale | undefined;
  list: AnnoScale[];
  vp?: ViewportEntity;
  locked?: boolean;
  /** 뷰포트 축척이 주석 축척과 같은지 */
  synced?: boolean;
}

export const VP_LOCKED = 0x4000;

export function shownScale(app: App): Shown {
  const st = app.active;
  if (!st || st.blockEdit) return { where: 'none', scale: undefined, list: [] };
  const idx = new ScaleIndex(st.doc);
  const list = idx.list;
  if (st.msVp) {
    const vp = st.doc.entityIndex.get(st.msVp.handle);
    if (vp?.type === 'VIEWPORT') {
      const s = viewportAnnoScale(st.doc, vp, list);
      return { where: 'viewport', scale: s, list, vp, locked: (vp.flags & VP_LOCKED) !== 0, synced: s ? viewportSynced(vp, s) : true };
    }
  }
  if (st.space === MODEL) return { where: 'model', scale: currentScale(st.doc, list), list };
  return { where: 'paper', scale: unitScale(list) ?? { name: '1:1', paper: 1, drawing: 1, unit: true }, list };
}

/** 새 주석 객체·AIOBJECTSCALEADD가 쓰는 "현재 주석 축척"(공간 키 기준) */
export function scaleForSpace(app: App, st: DocState, space: string): AnnoScale | undefined {
  const list = new ScaleIndex(st.doc).list;
  if (tableKey(space) === MODEL) {
    if (st.msVp) {
      const vp = st.doc.entityIndex.get(st.msVp.handle);
      if (vp?.type === 'VIEWPORT') return viewportAnnoScale(st.doc, vp, list);
    }
    return currentScale(st.doc, list);
  }
  void app;
  return unitScale(list);
}

// ---------------------------------------------------------------------------
// CANNOSCALE 전환
// ---------------------------------------------------------------------------

/** ANNOAUTOSCALE 도면층 규칙 */
function layerAllows(st: DocState, e: Entity, mode: number): boolean {
  const l = st.doc.layers.get(tableKey(e.layer));
  if (!l) return true;
  switch (mode) {
    case 1:
      return !l.off && !l.frozen && !l.locked;
    case 2:
      return !l.off && !l.frozen;
    case 3:
      return !l.locked;
    default:
      return true;
  }
}

/** ANNOAUTOSCALE: 바꾸기 전 축척을 지원하던 모형 공간 주석 객체에 새 축척을 더한다(같은 명령 취소 단계) */
function autoscaleOps(st: DocState, from: string, to: string, label: string, group: number): number {
  const mode = annoAutoscale();
  if (mode < 1) return 0;
  const env = envFor(st);
  const ops: EditOp[] = [];
  let n = 0;
  for (const e of st.doc.blocks.get(MODEL)?.entities ?? []) {
    const s = annoState(st.doc, e, env.idx);
    if (!s || s.foreign || !s.byScale.has(from.toUpperCase()) || s.byScale.has(to.toUpperCase()) || !layerAllows(st, e, mode)) continue;
    const r = addScales(env, e, [to]);
    ops.push(...r.ops);
    if (r.entity !== e) ops.push({ kind: 'modify', block: MODEL, before: e, after: r.entity });
    n++;
  }
  commitOwn(st, label, ops, group);
  return n;
}

/**
 * 모형 CANNOSCALE을 바꾼다: 변수(DICTIONARYVAR) + 그 축척을 가진 모형 공간 주석 객체는 그 표현을 보인다.
 * ANNOAUTOSCALE이 켜져 있으면 먼저 축척을 더한다. 한 번의 명령 취소.
 */
export function setCannoscale(app: App, st: DocState, name: string, group: number, label = 'CANNOSCALE'): AnnoScale | null {
  const list = ensureScaleList(st, label, group);
  const s = findScale(list, name);
  if (!s) return null;
  const before = currentScale(st.doc, list);
  if (before && before.name.toUpperCase() !== s.name.toUpperCase()) autoscaleOps(st, before.name, s.name, label, group);
  const env = envFor(st);
  const ops: EditOp[] = [];
  dictVarOps(st.doc, 'CANNOSCALE', s.name, env.alloc, ops);
  for (const e of st.doc.blocks.get(MODEL)?.entities ?? []) {
    if (!e.xdict && !e.xdata && e.type !== 'INSERT') continue;
    const r = switchScale(env, e, s.name);
    if (r.entity === e && !r.ops.length) continue;
    ops.push(...r.ops);
    if (r.entity !== e) ops.push({ kind: 'modify', block: MODEL, before: e, after: r.entity });
  }
  commitOwn(st, label, ops, group);
  void app;
  return s;
}

// ---------------------------------------------------------------------------
// 뷰포트 주석 축척
// ---------------------------------------------------------------------------

const VP_KEY = 'ASDK_XREC_ANNOTATION_SCALE_INFO';

/** 뷰포트의 주석 축척 레코드를 쓰고(없으면 확장 사전과 함께 만든다) 바뀐 뷰포트를 돌려준다 */
function viewportRecordOps(st: DocState, vp: ViewportEntity, scaleH: string, ops: EditOp[]): ViewportEntity {
  const doc = st.doc;
  let out = vp;
  let xd = dictOf(doc, vp.xdict);
  if (!xd) {
    const h = st.session.newHandle();
    xd = { type: 'DICTIONARY', handle: h, owner: upper(vp.handle), entries: new Map(), hardOwner: true, cloning: 1 };
    ops.push({ kind: 'object', key: h, before: null, after: xd });
    out = { ...vp, xdict: h };
  }
  const xh = entryOf(xd, VP_KEY);
  const x = xh ? doc.objects.get(xh) : undefined;
  if (x && x.type === 'XRECORD') {
    const rec = x as XRecordObject;
    const data = rec.data.some((t) => t.code === 340) ? rec.data.map((t) => (t.code === 340 ? { code: 340, value: scaleH } : t)) : [...rec.data, { code: 340, value: scaleH }];
    ops.push({ kind: 'object', key: upper(rec.handle), before: rec, after: changed(rec, { data }) });
  } else {
    const h = st.session.newHandle();
    const rec: XRecordObject = {
      type: 'XRECORD',
      handle: h,
      owner: upper(xd.handle),
      reactors: [upper(xd.handle)],
      cloning: 1,
      data: [
        { code: 90, value: 1 },
        { code: 340, value: scaleH },
      ],
    };
    ops.push({ kind: 'object', key: h, before: null, after: rec });
    setDictEntries(doc, ops, xd, [...xd.entries, [VP_KEY, h]]);
  }
  return out;
}

/** 뷰포트가 든 배치 블록 키 */
export function layoutKeyOf(st: DocState, vp: ViewportEntity): string | null {
  const owner = vp.owner?.toUpperCase();
  const lay = owner ? st.doc.layouts.find((l) => l.blockRecord.toUpperCase() === owner) : undefined;
  if (lay) return tableKey(lay.blockName);
  for (const l of st.doc.layouts) if (st.doc.blocks.get(tableKey(l.blockName))?.entities.some((e) => e.handle === vp.handle)) return tableKey(l.blockName);
  return null;
}

/**
 * 뷰포트의 주석 축척을 바꾼다. viewScale이면 뷰포트 축척도 그 축척으로(뷰 중심은 그대로).
 * ANNOAUTOSCALE은 주석 축척이 바뀔 때 바꾸기 전 축척을 가진 모형 공간 주석 객체에 새 축척을 더한다.
 */
export function setViewportAnnoScale(st: DocState, vp: ViewportEntity, name: string, viewScale: boolean, group: number, label = 'CANNOSCALE'): AnnoScale | null {
  const lay = layoutKeyOf(st, vp);
  if (!lay) return null;
  const list = ensureScaleList(st, label, group);
  const s = findScale(list, name);
  if (!s?.handle) return null;
  const before = viewportAnnoScale(st.doc, vp, list);
  if (before && before.name.toUpperCase() !== s.name.toUpperCase()) autoscaleOps(st, before.name, s.name, label, group);
  const cur = (st.doc.entityIndex.get(vp.handle) as ViewportEntity | undefined) ?? vp;
  const ops: EditOp[] = [];
  let after = viewportRecordOps(st, cur, upper(s.handle), ops);
  if (viewScale && !(cur.flags & VP_LOCKED)) after = { ...after, viewHeight: (cur.height * s.drawing) / s.paper };
  if (after !== cur) ops.push({ kind: 'modify', block: lay, before: cur, after });
  commitOwn(st, label, ops, group);
  return s;
}

/** 뷰포트 축척 = 주석 축척(동기화) */
export function syncViewportScale(st: DocState, vp: ViewportEntity, group: number): boolean {
  const lay = layoutKeyOf(st, vp);
  const s = viewportAnnoScale(st.doc, vp);
  if (!lay || !s || vp.flags & VP_LOCKED || viewportSynced(vp, s)) return false;
  commitOwn(st, 'VPSCALE', [{ kind: 'modify', block: lay, before: vp, after: { ...vp, viewHeight: (vp.height * s.drawing) / s.paper } }], group);
  return true;
}

/** 지금 보이는 곳의 주석 축척을 바꾼다(상태 막대·명령). 도면 공간이면 false */
export function chooseScale(app: App, name: string, group = newGroup()): boolean {
  const st = app.active;
  if (!st) return false;
  const sh = shownScale(app);
  if (sh.where === 'model') return !!setCannoscale(app, st, name, group);
  if (sh.where === 'viewport' && sh.vp) {
    if (sh.locked) {
      app.cmd.print('뷰포트가 잠겨 있어 축척을 바꿀 수 없습니다.', 'err');
      return false;
    }
    return !!setViewportAnnoScale(st, sh.vp, name, true, group);
  }
  return false;
}

/** 지금 탭의 ANNOALLVISIBLE */
export function tabKey(st: DocState): string {
  return st.msVp?.layout ?? (st.blockEdit ? MODEL : st.space);
}

export function setAllVisible(st: DocState, on: boolean, group = newGroup()): void {
  commitOwn(st, 'ANNOALLVISIBLE', allVisibleOps(st.doc, tabKey(st), on), group);
}

export function tabAllVisible(st: DocState): boolean {
  return allVisible(st.doc, tabKey(st));
}

// ---------------------------------------------------------------------------
// 편집 고리: 다른 명령이 만든 변경에 주석 처리를 붙인다(같은 명령 취소 단계)
// ---------------------------------------------------------------------------

/**
 * - 새 객체: 주석 문자 스타일의 TEXT·MTEXT, 주석 블록의 참조, 주석 치수 스타일의 치수, 주석 다중 지시선 스타일의
 *   다중 지시선은 그 공간의 현재 주석 축척(모형 = CANNOSCALE·활성 뷰포트, 배치 = 1:1)으로 주석 객체가 된다.
 * - 복사본(다른 객체의 확장 사전을 가리키는 새 객체): 자기 사전과 레코드를 얻는다.
 * - 바뀐 주석 객체: 레코드가 따라간다(이동·회전·축척은 모든 축척 표현이 같이 움직인다).
 * - 주석이 아닌 블록 참조의 주석 속성(119차): 레코드가 없으면 그 공간의 주석 축척 레코드를 얻고, 있으면 편집을 따라간다.
 */
export function annotateTransaction(app: App, st: DocState, tx: Transaction): Transaction {
  if (ownTx.has(tx) || !tx.ops.some((o) => (o.kind === 'add' || o.kind === 'modify') && isLayoutBlock(o.block))) return tx;
  const doc = st.doc;
  let env: EditEnv | null = null;
  const getEnv = (): EditEnv => {
    if (!env) {
      env = envFor(st);
      env.taken = new Set(tx.ops.filter((o) => o.kind === 'blockDef').map((o) => o.key));
    }
    return env;
  };
  const extra: EditOp[] = [];
  const dropBlocks = new Set<string>();
  let listMade = false;
  /** 레코드의 340이 가리킬 축척 리스트(없는 도면은 같은 변경에서 기본 리스트를 만든다) */
  const withList = (): EditEnv => {
    const en = getEnv();
    if (!listMade) {
      const have = readScaleList(doc);
      const base = have.length ? have : defaultScales(isMetric(doc));
      // 다른 도면에서 붙여넣는 중이면 받는 도면 목록에 이름이 없는 원본 축척을 끝에 더한다(666차 — SCALELISTEDIT와 같은 리스트 편집 한 번)
      const more = pasteScalesMissing(base);
      if (!have.length || more.length) {
        const r = scaleListOps(doc, [...base, ...more], en.alloc);
        extra.unshift(...r.ops);
        en.idx.adopt(r.list);
      }
    }
    listMade = true;
    return en;
  };
  const out: EditOp[] = [];
  /** 이 확정에서 복사본의 원본으로 쓴 수(객체마다 — 655차; 666차부터 붙여넣기 원본도) */
  const used = new Map<Entity, number>();
  for (const op of tx.ops) {
    try {
      if (op.kind === 'add' && isLayoutBlock(op.block)) {
        const e = op.entity;
        const xd = dictOf(doc, e.xdict);
        if (xd && upper(xd.owner) !== upper(e.handle)) {
          const r = cloneRecordsForCopy(getEnv(), e, undefined);
          extra.push(...r.ops);
          out.push({ ...op, entity: r.entity });
          continue;
        }
        // 복사 명령은 확장 사전을 떼어 낸다: 고른 객체에서 원본을 찾아 그 레코드를 복사본 자리로 옮겨 준다
        if (!e.xdict && looksAnnotative(doc, e)) {
          const src = findCopySource(app, st, op.block, e, used);
          if (src?.xdict) {
            const r = cloneRecordsForCopy(getEnv(), { ...e, xdict: src.xdict }, src);
            extra.push(...r.ops);
            out.push({ ...op, entity: r.entity });
            continue;
          }
          // 다른 도면에서 붙여넣은 것(666차)·복사한 때 레코드가 있는 문자(687차): 클립보드가 들고 온 원본 도면의 축척 표현(`fromClip` — 문자는
          // 복사한 때 레코드 모두, 아니면 지금 표현 이름으로 첫 레코드), 나머지 표현은 확정 뒤 `pasteWithScales`가 더한다. 이름은 받는 도면 목록으로
          // 맞춘다(같은 이름이면 받는 도면 것)
          const ps = pasteSource(e, used);
          if (ps) {
            const r = fromClip(withList(), e, ps.from, ps.s);
            if (r.entity !== e) {
              extra.push(...r.ops);
              out.push({ ...op, entity: r.entity });
              pasting?.more.set(upper(r.entity.handle), ps.s.scales.map((s) => s.name));
              continue;
            }
          }
          if (annotativeFlag(e.xdata) === true) {
            const s = scaleForSpace(app, st, op.block);
            const r = s ? adoptRecords(withList(), e, s.name) : null;
            if (r && r.entity !== e) {
              extra.push(...r.ops);
              out.push({ ...op, entity: r.entity });
              continue;
            }
          }
        }
        if (wantsAnnotative(doc, e)) {
          const en = withList();
          const s = scaleForSpace(app, st, op.block);
          const scale = s ? en.idx.name(s.name) : undefined;
          if (scale) {
            const r = makeAnnotative(en, e, scale.name, { creating: true });
            if (r.entity !== e) {
              // 치수: 다시 그린 그림을 쓰므로 명령이 만든 옛 블록은 넣지 않는다
              if (e.type === 'DIMENSION' && r.entity.type === 'DIMENSION' && r.entity.block !== e.block) dropBlocks.add(tableKey(e.block));
              extra.push(...r.ops);
              out.push({ ...op, entity: r.entity });
              continue;
            }
          }
        }
      } else if (op.kind === 'blockDef' && op.before === null && op.after && pasting) {
        // 블록으로 붙여넣기(686차 — PASTEBLOCK·끌어 놓기의 [블록으로 붙여넣기]): 새 블록 정의 안 사본도 클립보드 표현을 지킨다(AutoCAD
        // 「Nonannotative blocks can contain annotative objects」 — 블록 안 주석 객체도 주석; 전에는 확장 사전을 지운 채 표현 0).
        // 짝은 `pasteWithScales`가 받은 목록 객체 그대로: 같은 도면 원본이 그대로면 그 레코드를 옮기고(683차 꼴), 아니면 클립보드 표현(666·668차 꼴)
        const p = pasting;
        let changed = false;
        const ents = op.after.entities.map((e) => {
          if (e.xdict || !looksAnnotative(doc, e)) return e;
          const o = p.live.get(e);
          if (o) {
            if (!o.xdict || doc.entityIndex.get(o.handle) !== o) return e;
            const r = cloneRecordsForCopy(getEnv(), { ...e, xdict: o.xdict }, o);
            extra.push(...r.ops);
            changed = true;
            return r.entity;
          }
          const s = p.scaleOf.get(e);
          if (!s) return e;
          // 블록 정의 안 사본은 짝 그대로(자리 같음 — 복사한 때 레코드도 그 자리 그대로, 687차)
          const r = fromClip(withList(), e, e, s);
          if (r.entity === e) return e;
          extra.push(...r.ops);
          changed = true;
          p.more.set(upper(r.entity.handle), s.scales.map((x) => x.name));
          return r.entity;
        });
        if (changed) {
          out.push({ ...op, after: { ...op.after, entities: ents } });
          continue;
        }
      } else if (op.kind === 'modify' && isLayoutBlock(op.block) && (op.before.xdict || op.before.xdata)) {
        if (!op.before.xdict && annotativeFlag(op.before.xdata) === undefined && !op.before.xdata?.some((x) => x.app.toUpperCase() === 'OPENCAD_ANNOSCALE')) {
          out.push(op);
          continue;
        }
        const st0 = annoState(doc, op.before, getEnv().idx);
        if (st0 && !st0.foreign) {
          const r = followEdit(getEnv(), op.before, op.after);
          extra.push(...r.ops);
          out.push(r.entity !== op.after ? { ...op, after: r.entity } : op);
          continue;
        }
      }
    } catch (err) {
      console.warn('주석 축척 처리 실패', err);
    }
    out.push(op);
  }
  // 주석이 아닌 블록 참조의 주석 속성(119차): 레코드가 없으면 그 공간의 주석 축척 레코드(크기 그대로), 있으면 편집을 따라간다
  for (let i = 0; i < out.length; i++) {
    const op = out[i]!;
    if ((op.kind !== 'add' && op.kind !== 'modify') || !isLayoutBlock(op.block)) continue;
    const e = op.kind === 'add' ? op.entity : op.after;
    if (!hasPlainAnnoAttribs(doc, e)) continue;
    try {
      const before = op.kind === 'modify' && op.before.type === 'INSERT' ? op.before : null;
      const en = e.attribs.some((a) => !a.mtext && annotativeFlag(a.xdata) === true) ? withList() : getEnv();
      const r = followPlainAttribs(en, before, e, scaleForSpace(app, st, op.block)?.name);
      if (!r.ops.length) continue;
      extra.push(...r.ops);
      out[i] = op.kind === 'add' ? { ...op, entity: r.entity } : { ...op, after: r.entity };
    } catch (err) {
      console.warn('주석 속성 처리 실패', err);
    }
  }
  if (!extra.length && !dropBlocks.size && out.every((o, i) => o === tx.ops[i])) return tx;
  const ops = out.filter((o) => !((o.kind === 'blockDef' || o.kind === 'blockRecord') && o.before === null && dropBlocks.has(o.key)));
  return { ...tx, ops: [...ops, ...extra] };
}

/** 주석 표지(또는 주석 블록)를 가진 객체 */
function looksAnnotative(doc: DocState['doc'], e: Entity): boolean {
  if (e.type === 'INSERT') return blockAnnotative(doc, e.block);
  return annotativeFlag(e.xdata) === true;
}

/**
 * 복사본의 원본. 복사 길(`copyEntity`)이 짝지어 준 원본이 이 도면 색인의 그 객체 그대로면 그것만 본다(667차 — 657차 결정 거리 ⑪⑫,
 * 사용자 결정 12-10 「오토캐드와 같은 방향으로」): 축척 복사(SCALE·그립 축척의 복사)한 주석 블록 참조도 배율이 달라도 제 원본의 축척 표현을
 * 받고, 축척 복사한 문자 높이가 다른 같은 글 원본 높이와 우연히 같아도 그 원본을 고르지 않는다. 짝 없는 블록 참조는 새로 넣은 참조
 * (-INSERT 등)라 원본이 없다 — 지금 주석 축척을 받는다(AutoCAD와 같음; 전에는 고르기 모음의 같은 블록·배율 참조 축척 목록을 받았다).
 * 짝이 클립보드 사본(붙여넣기)이고 같은 도면에 원본이 그대로면 그 색인 원본이 짝이다(683차 — `pasteWithScales`가 적음; 전에는 고르기 모음에서
 * 내용으로 찾아, COPYCLIP 뒤 이전 선택이 바뀌면 원본을 놓쳐 지금 축척 하나만 받거나 내용이 같은 다른 객체의 표현을 받았다).
 * 짝이 클립보드 표현을 쓰는 붙여넣기 사본(다른 도면 — 666차, 같은 도면에서 잘라 냄·지운 원본 — 668차)이면 고르기 모음을 보지 않는다(684차 —
 * 확정 고리가 `pasteSource`로 클립보드 표현을 받는다; 전에는 받는 도면 이전 선택에 내용이 같은 주석 객체가 있으면 그 객체의 표현을 받았다).
 * 그 밖의 짝 없는 객체는 전과 같이 지금 고른 것·직전 선택(복사 명령이 고른 객체)에서 종류·내용이 같은 주석 객체.
 * 같은 내용 원본이 여럿이면 이 확정에서 가장 적게 쓴 것(같으면 모음 차례 — 655차): 한 번에 복사한 원본 여럿이 복사본마다 제 짝을
 * 받는다(복사는 원본과 같은 차례로 복사본을 낸다 — 대칭·회전·축척 복사·붙여넣기·배열도 같음, 656차 셈). 원본이 하나면 늘 그것(배열처럼 한 원본의 복사본 여럿 — 전과 같음).
 * 문자는 높이까지 같은 원본이 없을 때만 글·스타일로 한 번 더 찾는다(656차): 축척 복사(SCALE·그립 축척의 복사)는 복사본 높이가 원본 × 배율이라
 * 전에는 원본을 못 찾아 지금 공간 축척 하나만 받았다(복사 없는 SCALE은 축척 목록을 지킨다). 레코드는 `cloneRecordsForCopy`의 닮음 변환(높이 비)이 함께 키운다.
 */
function findCopySource(app: App, st: DocState, block: string, e: Entity, used: Map<Entity, number>): Entity | null {
  /** 원본으로 쓸 수 있는 것: 같은 공간의 다른 객체이고 축척 표현 레코드가 있음 */
  const usable = (a: Entity): boolean => {
    if (a.handle === e.handle || !a.xdict || st.session.ownerOf(a.handle) !== tableKey(block)) return false;
    const s = annoState(st.doc, a);
    return !!s && !s.foreign && s.records.length > 0;
  };
  // 분해로 드러난 안쪽 객체(688차 — 685차 결정 거리 ⑤): 짝은 블록 정의 안 그 객체 — 그 레코드를 참조 변환(닮음)으로 옮겨 받는다(EXPLODE 도움말
  // 「exploding the block exposes the … nested block object」; 전에는 짝이 없어 지금 축척 하나). 정의 안 객체는 다른 공간이라 `usable`을 보지 않는다
  const x = explodedFrom(e);
  if (x) {
    const s = x.type === e.type && x.xdict && st.doc.entityIndex.get(x.handle) === x ? annoState(st.doc, x) : null;
    return s && !s.foreign && s.records.length ? x : null;
  }
  const c = copySourceOf(e);
  if (c && pasting?.scaleOf.has(c)) return null;
  const o = (c && pasting?.live.get(c)) ?? c;
  if (o && st.doc.entityIndex.get(o.handle) === o) {
    if (o.type !== e.type || !usable(o)) return null;
    used.set(o, (used.get(o) ?? 0) + 1);
    return o;
  }
  if (!o && e.type === 'INSERT') return null;
  // 지금 고른 것이 먼저(653차): 그립 복사는 물음 없이 고른 것만 복사해 직전 선택이 앞 명령의 것으로 남는다 — 그 안의 같은 내용 다른 객체를 원본으로 삼지 않게
  const pool: Entity[] = [];
  for (const h of new Set([...st.selection, ...app.lastSelection])) {
    const a = st.doc.entityIndex.get(h);
    if (a) pool.push(a);
  }
  const ok =
    (exact: boolean) =>
    (a: Entity): boolean =>
      sameContent(a, e, exact) && usable(a);
  return leastUsed(pool, used, ok(true)) ?? (e.type === 'TEXT' || e.type === 'MTEXT' ? leastUsed(pool, used, ok(false)) : null);
}

/** 종류·내용이 같은 객체(복사본과 원본 견주기). exact가 아니면 문자의 높이를 견주지 않는다(축척 복사 — 656차) */
function sameContent(a: Entity, e: Entity, exact: boolean): boolean {
  if (a.type !== e.type) return false;
  switch (e.type) {
    case 'TEXT':
    case 'MTEXT': {
      const b = a as typeof e;
      return b.text === e.text && b.style === e.style && (!exact || Math.abs(b.height - e.height) <= 1e-9 * Math.max(1, Math.abs(e.height)));
    }
    case 'INSERT':
      return tableKey((a as typeof e).block) === tableKey(e.block) && Math.abs(Math.abs((a as typeof e).scale.x) - Math.abs(e.scale.x)) <= 1e-9 * Math.max(1, Math.abs(e.scale.x));
    default:
      return true;
  }
}

/**
 * 후보 가운데 ok인 것에서 이 확정에서 가장 적게 쓴 것(같으면 후보 차례 — 655차)을 고르고 쓴 수를 올린다: 한 번에 복사한 원본 여럿이
 * 복사본마다 제 짝을 받는다(복사·붙여넣기는 원본과 같은 차례로 복사본을 낸다 — 656차 셈). 원본이 하나면 늘 그것.
 */
function leastUsed(cands: Iterable<Entity>, used: Map<Entity, number>, ok: (a: Entity) => boolean): Entity | null {
  let best: Entity | null = null;
  for (const a of cands) {
    if ((best && (used.get(a) ?? 0) >= (used.get(best) ?? 0)) || !ok(a)) continue;
    best = a;
    if (!used.get(a)) break;
  }
  if (best) used.set(best, (used.get(best) ?? 0) + 1);
  return best;
}

// ---------------------------------------------------------------------------
// 다른 도면에서 붙여넣기(666차 — 657차 결정 거리 ⑩, 사용자 결정 12-10 「오토캐드와 같은 방향으로」)
// ---------------------------------------------------------------------------

/** 클립보드 객체의 주석 축척 표현: 지금 표현 이름과 축척들(이름·용지·도면 — 받는 도면에서 이름으로 맞춘다) */
export interface ClipScales {
  readonly current: string;
  readonly scales: readonly AnnoScale[];
  /**
   * 문자(TEXT·MTEXT)의 복사한 때 레코드 — 축척마다 옮긴 자리까지(687차). 있으면 같은 도면에 원본이 그대로여도 이것을 쓴다(클립보드는
   * 복사한 때 객체를 담아 둠 — 뒤에 원본을 ANNORESET·축척 더하기로 바꿔도 붙인 사본은 복사한 때 표현)
   */
  readonly records?: readonly ClipRecord[];
}

/** 복사할 때(COPYCLIP·CUTCLIP·COPYBASE) 객체마다 원본 도면의 축척 표현을 적어 둔다(잘라 내도 남음). 주석 객체가 아니면 null */
export function clipScalesOf(doc: CadDocument, list: readonly Entity[]): (ClipScales | null)[] {
  let idx: ScaleIndex | null = null;
  return list.map((e) => {
    if (!e.xdict && !e.xdata && e.type !== 'INSERT') return null;
    idx ??= new ScaleIndex(doc);
    const s = annoState(doc, e, idx);
    if (!s || s.foreign) return null;
    const scales: AnnoScale[] = [];
    for (const k of s.scales) {
      const x = idx.name(k);
      if (x) scales.push({ name: x.name, paper: x.paper, drawing: x.drawing, unit: x.unit });
    }
    const cur = idx.name(s.current);
    if (!cur || !scales.length) return null;
    // 문자는 축척마다의 레코드도 복사한 때 사본으로(687차 — 축척마다 옮긴 자리)
    const records = clipRecordsOf(doc, e, idx);
    return records ? { current: cur.name, scales, records } : { current: cur.name, scales };
  });
}

/**
 * 클립보드 표현으로 붙여넣는 확정: 원본 후보(축척 표현이 있는 클립보드 객체 — 붙여넣기 짝)·그 표현, 같은 도면에 원본이 그대로인 붙여넣기 짝 →
 * 그 색인 원본(683차), 첫 레코드를 쓴 복사본(핸들 → 원본 축척 이름)
 */
let pasting: {
  readonly cands: readonly Entity[];
  readonly scaleOf: ReadonlyMap<Entity, ClipScales>;
  readonly live: ReadonlyMap<Entity, Entity>;
  readonly more: Map<string, string[]>;
} | null = null;

/** 받는 도면 목록(base)에 이름이 없는 붙여넣기 원본 축척(이름 대소문자 무시 — 같은 이름이면 받는 도면 것을 쓴다) */
function pasteScalesMissing(base: readonly AnnoScale[]): AnnoScale[] {
  const out: AnnoScale[] = [];
  if (!pasting) return out;
  const seen = new Set(base.map((s) => s.name.toUpperCase()));
  for (const c of pasting.scaleOf.values()) {
    for (const s of c.scales) {
      const k = s.name.toUpperCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ ...s });
    }
  }
  return out;
}

/**
 * 붙여넣은 복사본의 원본 축척 표현. 붙여넣기 짝(`copyEntity`가 받은 클립보드 객체)이 있으면 그 짝의 것만(668차: 같은 도면에서 원본이
 * 남은 객체의 사본이 내용이 같은 지운 원본의 표현을 받지 않게). 짝이 없으면 클립보드에서 종류·내용이 같은 것(가장 적게 쓴 것 — 666차)
 */
function pasteSource(e: Entity, used: Map<Entity, number>): { from: Entity; s: ClipScales } | null {
  const p = pasting;
  if (!p) return null;
  const a = copySourceOf(e) ?? leastUsed(p.cands, used, (x) => sameContent(x, e, true));
  const s = a ? p.scaleOf.get(a) : undefined;
  return a && s ? { from: a, s } : null;
}

/**
 * 붙여넣은 사본(확장 사전 없음)에 클립보드 표현의 레코드를 준다 — PASTECLIP·PASTEORIG·PASTEBLOCK이 함께 쓰는 한 곳. 복사한 때 레코드가
 * 있으면(문자 — 687차) 복사한 때 객체(from) → 사본으로 옮겨 모두 쓰고(축척마다 옮긴 자리 그대로 — 전에는 나머지 표현이 지금 표현 자리에서
 * 시작), 아니면 지금 표현 이름으로 첫 레코드(크기 그대로 — 666차; 나머지 표현은 확정 뒤 `pasteWithScales`가 더한다)
 */
function fromClip(env: EditEnv, e: Entity, from: Entity, s: ClipScales): { entity: Entity; ops: EditOp[] } {
  const r = s.records ? adoptClipRecords(env, e, from, s.records) : null;
  return r && r.entity !== e ? r : adoptRecords(env, e, s.current);
}

/**
 * 클립보드 표현으로 붙여넣기(PASTECLIP·PASTEORIG·COMPAREIMPORT): AutoCAD는 주석 객체를 다른 도면에 붙이면 그 객체의 축척 표현을 함께
 * 가져오고, 받는 도면 축척 목록에 없는 축척은 더한다(같은 이름이 있으면 받는 도면 것). 전에는 확정 고리가 원본을 받는 도면의 고르기 모음에서만
 * 찾아 받는 도면 지금 공간 축척 하나만 받았다(크기는 원본의 지금 표현 그대로 — 다른 축척 이름이 붙음 — 666차).
 * 같은 도면이어도 원본이 이 도면 색인에 없으면(잘라 냄·지움) 클립보드가 들고 온 표현을 쓴다(668차 — 전에는 고르기 모음에 원본이 없어 지금
 * 공간 축척 하나만 받았다). 같은 도면이고 원본이 그대로면 그 색인 원본을 짝으로 적어 확정 고리가 원본 레코드를 옮긴다(683차 — 전에는
 * 고르기 모음(655·656차)에서 내용으로 찾아 COPYCLIP 뒤 이전 선택이 바뀌면 원본을 놓쳤다).
 * 문자(TEXT·MTEXT)는 클립보드가 복사한 때 레코드를 들고 오므로 같은 도면·다른 도면·잘라 냄 모두 그것을 쓴다(687차 — 축척마다 옮긴 자리 그대로;
 * 「About Using the Clipboard」 「It retains all relevant object information」, 클립보드는 복사한 때 객체를 담아 둠. 전에는 다른 도면·잘라 냄이면
 * 나머지 표현이 지금 표현 자리에서 시작했고, 같은 도면이면 붙일 때의 원본 레코드라 COPYCLIP 뒤 ANNORESET·축척 더하기가 사본에 따라왔다).
 * clip.entities는 commit이 `copyEntity`에 넘기는 사본 그대로(붙여넣기 짝 — 같은 도면이면 핸들이 원본 핸들), scales는 그 차례의 원본 표현.
 * commit(붙여넣기 확정)을 감싸 확정 고리가 클립보드에서 원본 짝을 찾게 하고, 뒤에 남은 표현을 더한 다음 받는 도면 그 공간의 주석 축척을
 * 가진 객체는 그 표현을 보인다(CANNOSCALE을 바꿀 때와 같음). 모두 같은 명령 취소 단계(group). 클립보드 표현을 쓸 객체가 없으면 commit만.
 */
export function pasteWithScales<T>(
  app: App,
  st: DocState,
  clip: { readonly doc: CadDocument; readonly entities: readonly Entity[]; readonly scales: readonly (ClipScales | null)[] },
  label: string,
  group: number | undefined,
  commit: () => T,
): T {
  const scaleOf = new Map<Entity, ClipScales>();
  const live = new Map<Entity, Entity>();
  clip.entities.forEach((e, i) => {
    const s = clip.scales[i];
    if (!s) return;
    const o = clip.doc === st.doc && !s.records ? st.doc.entityIndex.get(e.handle) : undefined;
    if (o) live.set(e, o);
    else scaleOf.set(e, s);
  });
  if (!scaleOf.size && !live.size) return commit();
  const p = { cands: [...scaleOf.keys()], scaleOf, live, more: new Map<string, string[]>() };
  const out = ((): T => {
    pasting = p;
    try {
      return commit();
    } finally {
      pasting = null;
    }
  })();
  const each = (f: (env: EditEnv, e: Entity, at: { names: string[]; block: string }) => { entity: Entity; ops: EditOp[] }): void => {
    const env = envFor(st);
    const ops: EditOp[] = [];
    for (const [h, names] of p.more) {
      const e = st.doc.entityIndex.get(h);
      const block = st.session.ownerOf(h);
      if (!e || !block) continue;
      const r = f(env, e, { names, block });
      ops.push(...r.ops);
      if (r.entity !== e) ops.push({ kind: 'modify', block, before: e, after: r.entity });
    }
    commitOwn(st, label, ops, group);
  };
  each((env, e, { names }) => addScales(env, e, names));
  each((env, e, { block }) => {
    // 블록 정의 안(686차 PASTEBLOCK)은 참조를 넣는 지금 공간의 축척 — PASTECLIP과 같은 보이는 표현(없으면 그대로)
    const s = scaleForSpace(app, st, isLayoutBlock(block) ? block : st.space);
    return s ? switchScale(env, e, s.name) : { entity: e, ops: [] };
  });
  return out;
}

/** 편집 고리를 단다: App의 확정 고리(commitHooks)의 확정 직전(before) — App이 모든 문서의 편집 세션에 잇는다 */
export function installAnnoHooks(app: App): void {
  addHook(app.commitHooks, { name: 'annoscale', before: (st: DocState, tx: Transaction) => annotateTransaction(app, st, tx) });
}

// ---------------------------------------------------------------------------
// 표시: CANNOSCALE·ANNOALLVISIBLE·축척 리스트가 바뀌면(명령 취소 포함) 모든 공간을 다시 그린다
// ---------------------------------------------------------------------------

const sigs = new WeakMap<DocState, { gen: number; sig: string }>();

function signature(st: DocState): string {
  const doc = st.doc;
  const parts: string[] = [currentScale(doc)?.name ?? '', allVisible(doc, MODEL) ? '1' : '0'];
  for (const l of doc.layouts) parts.push(allVisible(doc, l.blockName) ? '1' : '0');
  for (const s of readScaleList(doc)) parts.push(`${s.name}:${s.paper}:${s.drawing}`);
  return parts.join('|');
}

/**
 * 연 도면 맞추기(AutoCAD가 CANNOSCALE을 기본 레코드와 다른 축척으로 두고 저장한 도면): 모형 공간 주석 객체가 CANNOSCALE의
 * 레코드를 가지면 객체 데이터를 그 표현으로 바꾸고 그 레코드를 기본으로 한다. 화면은 이미 그 표현이므로 그림은 같고,
 * 그립·스냅이 화면과 맞게 된다. 읽은 직후의 정리이므로 명령 취소 기록·수정 표시를 남기지 않는다(워커 문서에도 같이 적용).
 */
export function normalizeShown(app: App, st: DocState): number {
  const list = readScaleList(st.doc);
  const cur = currentScale(st.doc, list);
  if (!cur || !list.length) return 0;
  const env: EditEnv = {
    doc: st.doc,
    alloc: () => {
      throw new Error('새 핸들 없음');
    },
    idx: new ScaleIndex(st.doc),
  };
  const ops: EditOp[] = [];
  let n = 0;
  for (const e of st.doc.blocks.get(MODEL)?.entities ?? []) {
    if (!e.xdict) continue;
    try {
      const s = annoState(st.doc, e, env.idx);
      if (!s || s.foreign || s.current === cur.name.toUpperCase() || !s.byScale.get(cur.name.toUpperCase())) continue;
      const r = switchScale(env, e, cur.name);
      if (r.entity === e) continue;
      ops.push(...r.ops, { kind: 'modify', block: MODEL, before: e, after: r.entity });
      n++;
    } catch {
      /* 새 객체가 필요한 객체(그림이 없는 치수 등)는 그대로 둔다 */
    }
  }
  if (!ops.length) return 0;
  applyOps(st.doc, ops);
  app.engine.edit(st.docId, ops);
  return n;
}

/**
 * 연 도면 맞추기: 예전 빌드가 자체 기록(OPENCAD_ANNOSCALE)으로 저장한 주석 치수·해치·다중 지시선을 AutoCAD 레코드로 바꾼다
 * (다시 저장하면 AutoCAD에서도 축척 표현이 보인다). 읽은 직후의 정리이므로 명령 취소 기록·수정 표시를 남기지 않는다.
 */
export function upgradeOwnOnOpen(app: App, st: DocState): number {
  if (!readScaleList(st.doc).length) return 0;
  const env = envFor(st);
  const ops: EditOp[] = [];
  let n = 0;
  for (const [key, b] of st.doc.blocks) {
    for (const e of b.entities) {
      if (!e.xdata || !ownRecord(e.xdata)) continue;
      try {
        const r = upgradeOwnRecords(env, e);
        if (r.entity === e && !r.ops.length) continue;
        ops.push(...r.ops);
        if (r.entity !== e) ops.push({ kind: 'modify', block: key, before: e, after: r.entity });
        n++;
      } catch (err) {
        console.warn('주석 축척 자체 기록 바꾸기 실패', err);
      }
    }
  }
  if (!ops.length) return 0;
  applyOps(st.doc, ops);
  app.engine.edit(st.docId, ops);
  return n;
}

/** 상태가 바뀐 문서의 장면을 다시 그린다(상태 막대가 새로 그려질 때마다 부른다 — 편집·명령 취소 뒤 포함) */
export function watchAnnoDisplay(app: App): void {
  for (const st of app.docs) {
    const cur = sigs.get(st);
    if (cur && cur.gen === st.gen) continue;
    if (!cur) {
      try {
        upgradeOwnOnOpen(app, st);
        normalizeShown(app, st);
      } catch (e) {
        console.warn('주석 축척 맞추기 실패', e);
      }
    }
    const sig = signature(st);
    sigs.set(st, { gen: st.gen, sig });
    if (cur && cur.sig !== sig) {
      st.dropLtVariants(app.view.renderer);
      app.edits.rebuildEverything(st);
    }
  }
}
