/**
 * 옛 판으로 쓰기(716차): 그 판에 칸이 없는 값을 AutoCAD가 남기는 꼴로 바꾼 문서(oldVersionForWrite)와, 꼴이 없어 빠지는 값의 셈(versionLosses).
 * DXF·DWG 쓰기가 함께 부른다(원래 문서는 바꾸지 않는다).
 *
 * 바꿔 남기는 것: 여러 줄 문자의 틀(io/mtextframe.ts) · R2007 치수 변수와 블록 단위(io/recxdata.ts) · 여러 줄 문자의 정한 높이(ACAD_MTEXT_DEFINED_HEIGHT —
 * AutoCAD R2000 파일의 묶음, edit/util/mtextcols.ts) · 치수·지시선·공차 재지정의 새 변수(718차 — 그 판의 DSTYLE에는 그 판의 변수만, io/recxdata.ts oldDimOverrides).
 * 셈: 기본값과 다른 값만 센다 — 기본값은 다시 열어도 같아 잃는 것이 없다. 빠진 값은 종류와 개수를 쓰기 경고로 돌려주고 저장 전 확인(app/saveloss.ts)이 보인다.
 * 빠뜨린 종류가 없는지는 모든 칸에 값을 넣은 도면의 왕복(tests/robust/savekeep715.test.ts의 KNOWN)이 칸마다 견준다.
 */
import { shadePlotOf } from '../core/finalize';
import { DIM_OLD_XDATA, DIM_VAR_CODES, DIM_VAR_DEFAULTS } from '../core/dimvars';
import type { AttribEntity, BlockRecord, CadColor, CadDocument, CadObject, DictionaryObject, DimStyle, Entity, GenericObject, HeaderValue, Layout, Linetype, MLeaderStyleObject, MLineStyleObject, MTextEntity, PlotSettingsObject, ReadWarning, ScaleObject, XRecordObject } from '../core/model';
import { tableKey } from '../core/model';
import { dictOf, entryOf } from '../edit/annoscale/scales';
import { dictVarOps, readDictVar } from '../edit/annoscale/vars';
import { compareVar, normalizeStored } from '../edit/compare/settings';
import { dimStyleOf } from '../edit/dim/vars';
import { fieldCount } from '../edit/field/store';
import { columnXDataOf, hasDefinedHeight, withColumnXData } from '../edit/util/mtextcols';
import type { TextEngine } from '../text/layout';
import { DEFAULT_HEADER, HEADER_VARS, METRIC_HEADER, R12_HEADER_VARS } from './dxf/headervars';
import { drawingProps } from './dwgprops';
import { nextHandle } from './mlattr-write';
import { FRAME_AS_POLYLINE, framePolyline, withFrameLink } from './mtextframe';
import { blockUnitsXData, dimStyleXData, oldDimOverrides, oldDimXData } from './recxdata';
import { dxfRawFor } from './dxf/rawkeep';

type Ext = 'dwg' | 'dxf';

// ---------------------------------------------------------------------------
// 바꿔 남기기
// ---------------------------------------------------------------------------

/** ver(1009·1015 …)로 쓸 문서. 바꿀 것이 없으면 원래 문서 그대로 */
export function oldVersionForWrite(doc: CadDocument, ver: number, text?: TextEngine): { doc: CadDocument; warnings: ReadWarning[] } {
  if (ver >= 1032) return { doc, warnings: [] };
  const out: CadDocument = { ...doc };
  let changed = false;
  let next = 0;
  const newHandle = (): string => {
    if (!next) next = nextHandle(doc);
    return (next++).toString(16).toUpperCase();
  };

  // 여러 줄 문자: 틀 → 폴리선과 확장 자료, 정한 높이(R2007부터의 칸) → 확장 자료
  let loose = 0;
  const heightX = ver >= 1015 && ver < 1021;
  for (const [key, b] of doc.blocks) {
    let list: Entity[] | null = null;
    for (let i = 0; i < b.entities.length; i++) {
      const e = b.entities[i]!;
      let put: Entity[] | null = null;
      if (e.type === 'MTEXT') {
        const framed = (e.backgroundFlags & 16) !== 0;
        const tall = heightX && !e.columns && hasDefinedHeight(e.rectHeight) && !columnXDataOf(e.xdata);
        if (framed || tall) {
          let m: MTextEntity = e;
          const pl = framed ? framePolyline(e, doc.textStyles.get(tableKey(e.style)), text) : null;
          if (pl) {
            pl.handle = newHandle();
            const cols = (e.columns?.count ?? 0) > 1 || (columnXDataOf(e.xdata)?.info?.count ?? 0) > 1;
            if (cols) loose++;
            const linked = ver >= 1015 && !cols;
            m = withFrameLink(m, linked ? pl.handle : null);
            // 90의 16은 R2013 DXF에만 폴리선과 함께 있다
            if (!(linked && ver >= 1027)) m.backgroundFlags &= ~16;
          }
          if (tall) m = { ...m, xdata: withColumnXData(m.xdata, { definedHeight: e.rectHeight! }) };
          put = pl ? [m, pl] : [m];
        }
      } else if (ver < 1024 && (e.type === 'DIMENSION' || e.type === 'LEADER' || e.type === 'TOLERANCE') && e.overrides) {
        // 재지정: 그 판에 없는 변수는 DSTYLE에서 빼고 R2000·R2004의 R2007 변수는 묶음으로(DXF 쓰기는 overrides로, DWG 쓰기는 xdata로 쓴다 — 둘을 함께)
        const o = oldDimOverrides(doc, e.overrides, ver);
        if (o) put = [{ ...e, overrides: Object.keys(o.keep).length ? o.keep : undefined, xdata: oldDimXData(e.xdata, o) }];
      }
      if (put) {
        list ??= b.entities.slice(0, i);
        list.push(...put);
      } else list?.push(e);
    }
    if (!list) continue;
    if (out.blocks === doc.blocks) out.blocks = new Map(doc.blocks);
    changed = true;
    out.blocks.set(key, { ...b, entities: list });
  }

  if (ver >= 1015 && ver < 1021) {
    // 치수 스타일의 R2007 변수(선종류는 핸들로 가리키므로 핸들이 없는 선종류에는 붙여 준다)
    const styles = new Map<string, DimStyle>();
    const ltypes = new Map<string, Linetype>();
    const handleOf = (name: string): string | undefined => {
      const k = tableKey(name);
      const l = ltypes.get(k) ?? doc.linetypes.get(k);
      if (!l) return undefined;
      if (!l.handle) ltypes.set(k, { ...l, handle: newHandle() });
      return l.handle || ltypes.get(k)!.handle;
    };
    for (const [k, d] of doc.dimStyles) {
      const xdata = dimStyleXData(d, handleOf);
      if (xdata !== d.xdata) styles.set(k, { ...d, xdata });
    }
    if (styles.size) out.dimStyles = new Map([...doc.dimStyles].map(([k, d]) => [k, styles.get(k) ?? d]));
    if (ltypes.size) out.linetypes = new Map([...doc.linetypes].map(([k, l]) => [k, ltypes.get(k) ?? l]));
    const recs = new Map<string, BlockRecord>();
    for (const [k, r] of doc.blockRecords) {
      const xdata = blockUnitsXData(r);
      if (xdata !== r.xdata) recs.set(k, { ...r, xdata });
    }
    if (recs.size) out.blockRecords = new Map([...doc.blockRecords].map(([k, r]) => [k, recs.get(k) ?? r]));
    changed ||= styles.size > 0 || recs.size > 0;
  }
  return { doc: changed ? out : doc, warnings: loose ? [{ code: 'mtext.frame_as_polyline', message: FRAME_AS_POLYLINE, count: loose }] : [] };
}

/**
 * 파일 밖 도면 변수(`memoVars` — 이름 있는 객체 사전이 없던 도면(R12 DXF 등)에서 바꾼 DIMLAYER·FIELDEVAL·도면 비교 변수, app/docvars.ts)를
 * R13 뒤 판으로 쓸 때 도면 변수 사전(AcDbVariableDictionary)의 DICTIONARYVAR로 둔 문서(723차). 루트 사전이 없으면 그것부터 만든다 —
 * 그 판의 쓰기는 어차피 루트 사전을 만들어 쓰므로 자리가 있고, 사전 있는 도면에서 바꾼 같은 변수는 거기 남는다(640·639·641차).
 * 전에는 R2018 DWG·DXF로 저장해도 빠지고 저장 전 확인에도 없었다. R12는 자리가 없어 versionLosses가 도면 변수로 센다.
 * 사전에 이미 있는 변수는 그 값을 둔다(앱도 그 값을 읽는다 — docVar). 원래 문서는 바꾸지 않는다(바꿀 것이 없으면 그대로)
 */
export function memoVarsForWrite(doc: CadDocument, ver: number): CadDocument {
  if (ver <= 1009 || !doc.memoVars?.size) return doc;
  const out: CadDocument = { ...doc, objects: new Map(doc.objects) };
  let next = 0;
  const newHandle = (): string => {
    if (!next) next = nextHandle(doc);
    return (next++).toString(16).toUpperCase();
  };
  if (!dictOf(out, out.rootDictionary)) {
    const h = newHandle();
    out.objects.set(h, { type: 'DICTIONARY', handle: h, owner: '0', entries: new Map(), hardOwner: false, cloning: 1 } as DictionaryObject);
    out.rootDictionary = h;
  }
  for (const [name, value] of doc.memoVars) {
    if (readDictVar(doc, name) !== undefined) continue;
    for (const op of dictVarOps(out, name, value, newHandle)) {
      if (op.kind !== 'object') continue;
      if (op.after) out.objects.set(op.key, op.after);
      else out.objects.delete(op.key);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// 빠지는 값의 셈
// ---------------------------------------------------------------------------

export const VALUES_DROPPED = '이 형식·버전에 자리가 없는 값을 뺐습니다(객체는 남습니다).';
export const DIMVARS_DROPPED = '이 형식·버전에 없는 치수 스타일 변수를 뺐습니다.';
export const HEADER_DROPPED = '이 형식·버전에 없는 도면 변수를 뺐습니다.';
export const OBJECTS_DROPPED = '이 형식·버전에 없는 객체를 뺐습니다.';

/** 쓰기가 정하는 머리말 변수(도면에 정한 값이 아니다): 판·코드 페이지·핸들 씨앗·GUID·시각·저장한 사람 */
const WRITER_VARS = /^\$(ACADVER|ACADMAINTVER|DWGCODEPAGE|HANDSEED|REQUIREDVERSIONS|FINGERPRINTGUID|VERSIONGUID|LASTSAVEDBY|TD[A-Z]+|CUSTOMPROPERTY(TAG)?|HANDLING|TILEMODE)$/;

const sameValue = (a: HeaderValue | undefined, b: HeaderValue | undefined): boolean => {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a));
  if (typeof a === 'string' && typeof b === 'string') return tableKey(a) === tableKey(b);
  if (a && b && typeof a === 'object' && typeof b === 'object') return a.x === b.x && a.y === b.y && ((a as { z?: number }).z ?? 0) === ((b as { z?: number }).z ?? 0);
  return a === b;
};

/** 색 안에 트루컬러가 하나라도 있는지(다중 지시선·스타일처럼 색 칸이 여럿인 객체) */
function hasRgb(v: unknown): boolean {
  if (!v || typeof v !== 'object' || ArrayBuffer.isView(v)) return false;
  if (Array.isArray(v)) return v.some(hasRgb);
  const o = v as Record<string, unknown>;
  if (typeof o.aci === 'number') return (o as unknown as CadColor).rgb !== undefined;
  return Object.values(o).some(hasRgb);
}

/** 사용자가 정한 페이지 설정·UCS가 있는 배치인지(새 도면의 배치는 이름·장치·플롯 스타일 없이 1:1 — R12로 써도 잃는 것이 없다) */
function hasPageSetup(l: Layout): boolean {
  const p = l.plot;
  const named = !!p.pageSetupName || !!p.styleSheet || !!p.plotViewName || (!!p.printerName && !/^none(_device)?$/i.test(p.printerName));
  const placed = !!p.rotation || !!p.plotOrigin.x || !!p.plotOrigin.y || p.scaleNumerator !== p.scaleDenominator;
  return named || placed || !!l.elevation || l.ucsXAxis.x !== 1 || l.ucsYAxis.y !== 1 || !!l.ucsOrigin.x || !!l.ucsOrigin.y || !!l.ucsOrigin.z;
}

/**
 * R12의 여러 줄 속성(717차): 확장 사전이 없어 ACAD_MLATT 기록(io/mlattr-write.ts)을 둘 수 없다 — 값의 줄을 빈칸으로 이은 한 줄 속성이 되고
 * 폭·줄 간격·배경 채우기·틀이 빠진다. 전에는 알리지 않았다
 */
const MULTILINE_ONE_LINE = '여러 줄 속성(한 줄로)';

/**
 * R12의 여러 줄 문자 필드(720차): MTEXT는 줄마다 TEXT가 되고(io/dxf/wconvert.ts — 경고 r12.mtext_as_text) 필드 기록(OPENCAD_FIELD)은 옮기지 않는다 —
 * 필드가 마지막 값의 일반 문자가 된다. 저장 전 확인에는 「바뀜」만 보여 필드를 잃는지 알 수 없었다(필드 수를 센다)
 */
const FIELD_AS_TEXT = '필드(일반 문자로)';

/** 치수·지시선·공차 재지정 가운데 그 판에 꼴이 없어 빠지는 변수(718차 — io/recxdata.ts oldDimOverrides): 문자 채우기 색·R2010 문자 방향, R12의 R13 뒤 변수 */
const OVERRIDE_VARS = '치수 재지정 변수';

/** AutoCAD 축척 리스트의 처음 항목(미터 1:n·n:1, 인치는 이름에 피트·인치 표시가 있다) — 사용자가 더한 축척만 센다 */
const FIRST_SCALE = /^(1:(1|2|4|5|8|10|16|20|30|40|50|100)|(2|4|8|10|100):1|.*['"].*)$/;

/**
 * R12로 쓸 때 객체 구역과 함께 빠지는 기록 가운데 사용자가 보는 것(721차): 사전 항목 이름으로 가려 값의 종류로 센다(사전 넷에 있는 화면 글).
 * 전에는 XRECORD·SCALE을 객체로만 세고 저장 전 확인(app/saveloss.ts)은 그 둘을 조용히 넘겨, 도면 특성·도면층 상태·뷰포트 주석 축척 등을 잃는 것을 알 수 없었다.
 * 앱·다른 프로그램이 제 자료를 둔 XRECORD는 전처럼 객체로 센다(보이지 않는다). 셈은 종류마다 그 기록의 수(재지정은 뷰포트·도면층 짝, 구속은 구속·매개변수 수)
 */
function r12Record(doc: CadDocument, o: CadObject, keys: ReadonlyMap<string, { key: string; dict: string }>): [kind: string, count: number] | null {
  if (o.type === 'SCALE') return FIRST_SCALE.test((o as ScaleObject).name ?? '') ? null : ['축척 리스트', 1];
  const at = keys.get(o.handle.toUpperCase());
  if (!at) return null;
  const key = at.key.toUpperCase();
  const parent = keys.get(at.dict)?.key.toUpperCase() ?? '';
  if (o.type === 'DICTIONARYVAR') {
    // 현재 주석 축척(CANNOSCALE — 1:1은 R12로 열어도 같다). 다른 도면 변수는 셈하지 않는다
    const v = (o as GenericObject).raw?.find((t) => t.code === 1)?.value;
    return key === 'CANNOSCALE' && v !== undefined && String(v).trim().toUpperCase() !== '1:1' ? ['현재 주석 축척', 1] : null;
  }
  if (o.type !== 'XRECORD') return null;
  const data = (o as XRecordObject).data;
  if (key === 'DWGPROPS') {
    // 저장한 사람은 쓰기가 정하고, 하이퍼링크 기준은 머리말 변수($HYPERLINKBASE)로도 센다. 빈 특성(AutoCAD가 늘 둔다)은 잃는 것이 없다(0)
    const p = drawingProps(doc);
    return ['도면 특성', [p.title, p.subject, p.author, p.keywords, p.comments, p.revisionNumber].some(Boolean) || p.custom.length ? 1 : 0];
  }
  if (parent === 'ACAD_LAYERSTATES') return ['도면층 상태', 1];
  if (parent === 'ACLYDICTIONARY' || parent === 'OPENCAD_LAYERFILTERS') return ['도면층 필터', 1];
  if (parent === 'ACSTSTANDARD') return ['CAD 표준', 1];
  if (key === 'OPENCAD_STANDARDS') return ['CAD 표준', Math.max(1, data.filter((t) => t.code === 1).length)];
  if (key === 'ASDK_XREC_ANNOTATION_SCALE_INFO') {
    const dict = doc.objects.get(at.dict);
    return dict?.owner && doc.entityIndex.get(dict.owner.toUpperCase())?.type === 'VIEWPORT' ? ['뷰포트 주석 축척', 1] : null;
  }
  if (/^ADSK_XREC_LAYER_\w+_OVR$/.test(key)) return ['뷰포트 재지정', data.filter((t) => t.code === 335).length];
  if (key === 'OPENCAD_CONSTRAINTS') return ['구속', data.filter((t) => t.code === 1 && /^(GC|DC|UP)$/.test(String(t.value))).length];
  return null;
}

/**
 * R12로 쓸 때 객체 구역과 함께 빠지는 도면 변수 사전(AcDbVariableDictionary)의 변수 가운데 앱이 도면에 두는 것(722차 — app/docvars.ts:
 * DIMLAYER 640차·FIELDEVAL 639차·도면 비교 변수 641차·MEASUREMODE 776차). 처음 값이 아니면 그 이름(머리말 변수처럼 「이 형식·버전에 없는 도면 변수」로 센다 —
 * 다시 열면 처음 값이 된다). 처음 값·앱이 읽지 않는 변수는 null(전처럼 세지 않는다). CANNOSCALE은 r12Record가 「현재 주석 축척」으로 센다
 */
function lostDocVar(o: GenericObject, keys: ReadonlyMap<string, { key: string; dict: string }>): string | null {
  const at = keys.get(o.handle.toUpperCase());
  const raw = o.raw?.find((t) => t.code === 1)?.value;
  if (!at || raw === undefined || keys.get(at.dict)?.key.toUpperCase() !== 'ACDBVARIABLEDICTIONARY') return null;
  return changedDocVar(at.key, raw);
}

/** 앱이 읽는 도면 변수가 처음 값이 아니면 그 이름(대문자 — 사전의 DICTIONARYVAR와 파일 밖 칸 memoVars가 함께 쓴다, 723차) */
function changedDocVar(key: string, raw: unknown): string | null {
  const name = key.toUpperCase();
  const v = String(raw).trim();
  // DIMLAYER: 빈 글·「.」은 현재 도면층(처음 값). FIELDEVAL: 0~31 정수가 아니면 앱이 처음 값 31로 읽는다
  if (name === 'DIMLAYER') return v && v !== '.' ? name : null;
  if (name === 'MEASUREMODE') return v === '1' ? name : null;
  if (name === 'FIELDEVAL') return v && Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) < 31 ? name : null;
  const c = compareVar(name);
  return c && normalizeStored(c, v) !== c.def ? name : null;
}

/**
 * ver·ext로 쓸 때 조용히 빠질 값의 경고(종류마다 개수). 다른 경고가 이미 알리는 것(R12에 없는 객체, 나누거나 바꾼 객체)은 넣지 않는다.
 * gone: 쓰기가 실제로 통째로 뺀 도형(728차 — DXF 쓰기가 넘긴다, io/dxf/writer.ts · 729차 — DWG 쓰기도 도형을 쓴 뒤 넘긴다, io/dwg/writer/index.ts). 없으면 그 판에 없는 밑그림만 뺀다고 본다
 */
export function versionLosses(doc: CadDocument, ext: Ext, ver: number, gone?: (e: Entity) => boolean): ReadWarning[] {
  const dxf = ext === 'dxf';
  const r12 = ver <= 1009;
  /**
   * 쓰기가 원본(그 판에서 읽은 것)으로 쓰는 객체 — 그 판에 없는 종류도 바꾸지 않는다. DWG는 원본 본문(725·726차 — io/dwg/writer/context.ts, 고쳤는지는 보지 않는다),
   * DXF는 원본 태그(727차 — io/dxf/rawkeep.ts, 쓰기와 같은 판단)
   */
  const sameRaw = (e: Entity): boolean => (dxf ? !!e.dxfRaw && !!dxfRawFor(e, ver) : e.dwgRaw?.version === `AC${ver}`);
  /**
   * 쓰기가 통째로 빼는 도형 — 그 값(색·투명도·선가중치 …)은 따로 세지 않는다: 뺀 객체의 경고가 알린다(727차 — 전에는 「객체는 남습니다」 줄에 한 번 더 셌다).
   * 728차: DXF는 쓰기가 실제로 뺀 것(gone)으로 — 전에는 R12에서 빼는 종류를 손으로 옮긴 표라 그림·와이어가 없는 ACIS·모르는 객체, 이름 모르는 쉐이프,
   * 모양이 잘못된 객체, 그림 블록 없는 표, 정의 없는 이미지, R12에서 뺀 배치의 객체 값을 한 번 더 셌다
   */
  const dropsWhole = gone ?? ((e: Entity): boolean => /UNDERLAY$/.test(e.type) && ver < (e.type === 'PDFUNDERLAY' ? 1024 : 1021) && !sameRaw(e));
  const values: Record<string, number> = {};
  const add = (kind: string, n = 1): void => {
    if (n) values[kind] = (values[kind] ?? 0) + n;
  };

  // --- 도형
  if (ver < 1024 || dxf) {
    const before2004 = ver < 1018;
    const before2007 = ver < 1021;
    const clear = (layer: string): boolean => (doc.layers.get(tableKey(layer))?.transparency ?? 255) === 255;
    // R2000 DWG는 도형의 트루컬러를 왕복 묶음(RTTcAl)으로 남긴다 — 언더레이만 남기지 않는다(dwg/xdata.ts)
    const common = (e: Entity): void => {
      if (before2004) {
        // 불투명(255)을 정한 객체는 도면층도 불투명하면 ByLayer가 되어도 같다. ByBlock(-2)은 제 값이 없다 — 물려줄 블록 참조·치수의 값을 센다(치수 그림 블록의 선이 모두 ByBlock)
        if (e.transparency >= 0 && !(e.transparency === 255 && clear(e.layer))) add('투명도');
        if (e.color.rgb !== undefined && (dxf || /UNDERLAY$/.test(e.type))) add('트루컬러');
      }
      if (!r12) return;
      if (e.lineweight !== -1 && e.lineweight !== -2 && e.lineweight !== undefined) add('선가중치');
      if (e.ltscale !== 1 && e.ltscale !== undefined) add('객체 선종류 축척');
      if (e.invisible) add('숨긴 객체(보이게 됨)');
    };
    for (const b of doc.blocks.values()) {
      // 외부 참조 블록은 정의만 쓴다(내용은 참조 파일에 있다)
      if (b.flags & 12) continue;
      for (const e of b.entities) {
        if (dropsWhole(e)) continue;
        if (ver < 1018) common(e);
        if (ver < 1024 && (e.type === 'DIMENSION' || e.type === 'LEADER' || e.type === 'TOLERANCE') && e.overrides) {
          // R12의 지시선·공차와 R2004 전의 호 길이·꺾기 반지름 치수(DXF — 726차: DWG도)는 다른 경고가 알린다(폴리선으로·없음·그림 블록 참조로)
          const other = e.type === 'DIMENSION' ? ver < 1018 && !!e.subtype && !sameRaw(e) : r12;
          if (!other) add(OVERRIDE_VARS, oldDimOverrides(doc, e.overrides, ver)?.dropped ?? 0);
        }
        switch (e.type) {
          case 'INSERT':
            if (before2007)
              for (const a of e.attribs) {
                if (before2004) common(a);
                if (a.lockPosition) add('속성 자리 잠금');
                if (r12 && a.mtext) add(MULTILINE_ONE_LINE);
              }
            break;
          case 'ATTDEF':
            if (before2007 && (e as AttribEntity).lockPosition) add('속성 자리 잠금');
            if (r12 && (e as AttribEntity).mtext) add(MULTILINE_ONE_LINE);
            break;
          case 'DIMENSION':
            if (before2007 && (e.flipArrow1 || e.flipArrow2)) add('치수 화살표 뒤집기');
            if (r12 && !e.subtype && ((e.attachment ?? 5) !== 5 || (e.lineSpacingStyle ?? 1) !== 1 || (e.lineSpacingFactor ?? 1) !== 1)) add('치수 문자 부착·줄 간격');
            break;
          case 'MTEXT':
            if (r12) add(FIELD_AS_TEXT, fieldCount(e));
            break;
          case 'HATCH':
            if (before2004 && !r12 && e.gradient?.enabled) add('그라데이션(단색으로)');
            break;
          case 'MPOLYGON':
            if (dxf && !r12 && e.fillColor) add('MPOLYGON 채움 색');
            break;
          case 'IMAGE':
          case 'WIPEOUT':
            if (ver < 1024 && !r12 && e.clipInverted) add('뒤집은 자르기(보통 자르기로)');
            break;
          case 'SPLINE':
            // 나선은 R2007부터 — DXF·DWG 쓰기가 스플라인으로 쓴다(726차: DWG도)
            if (before2007 && !r12 && e.helix && !sameRaw(e)) add('나선(스플라인으로)');
            break;
          case 'VIEWPORT':
            if (before2004 && e.shadePlotMode) add('음영 플롯');
            if (r12 && (e.clipBoundary || e.ucsPerViewport || e.styleSheet || e.renderMode)) add('뷰포트의 다각형 자르기·UCS·플롯 스타일');
            break;
        }
      }
    }
  }

  // --- 표
  for (const l of doc.layers.values()) {
    if (ver < 1018 && l.color.rgb !== undefined) add('트루컬러');
    if (!r12) continue;
    if (l.lineweight !== -3 && l.lineweight !== undefined) add('선가중치');
    if (l.transparency !== 255 && l.transparency !== undefined && !l.xdata?.some((x) => x.app.toUpperCase() === 'ACCMTRANSPARENCY')) add('투명도');
    // Defpoints는 이름으로 플롯하지 않는 도면층이다
    if (!l.plot && tableKey(l.name) !== 'DEFPOINTS') add('플롯하지 않는 도면층(플롯됨)');
    if (l.description) add('도면층 설명');
  }
  if (r12) for (const l of doc.linetypes.values()) if (l.elements.some((x) => x.flags & 6)) add('선종류의 문자·쉐이프');
  if (ver < 1021)
    for (const [k, r] of doc.blockRecords) {
      const name = r.name || k;
      if (name.startsWith('*')) continue;
      if (!r.explodable) add('블록 분해 금지');
      if (!r.scalable) add('블록 같은 축척');
      if (r12 && r.insertUnits) add('블록 단위');
    }
  if (r12) {
    for (const b of doc.blocks.values()) if (b.description) add('블록 설명');
    for (const v of doc.views.values()) if (v.renderMode) add('뷰·UCS 설정');
    for (const u of doc.ucs.values()) if (u.elevation) add('뷰·UCS 설정');
    for (const l of doc.layouts) if (hasPageSetup(l)) add('배치의 페이지 설정');
  }
  const shaded = (p: Layout['plot']): boolean => {
    const [m, r, d] = shadePlotOf(p);
    return m !== 0 || r !== 2 || d !== 300;
  };
  if (ver < 1018) for (const l of doc.layouts) if (shaded(l.plot)) add('음영 플롯');

  // --- 객체
  const objects: Record<string, number> = {};
  const drop = (type: string): void => {
    objects[type] = (objects[type] ?? 0) + 1;
  };
  // 사전 항목: 객체 핸들 → 항목 이름과 그 사전(R12의 기록 가르기 — 721차)
  const keys = new Map<string, { key: string; dict: string }>();
  if (r12)
    for (const d of doc.objects.values())
      if (d.type === 'DICTIONARY' || d.type === 'ACDBDICTIONARYWDFLT') for (const [k, h] of (d as DictionaryObject).entries) keys.set(h.toUpperCase(), { key: k, dict: d.handle.toUpperCase() });
  const stdTableStyle = (entryOf(dictOf(doc, entryOf(dictOf(doc, doc.rootDictionary), 'ACAD_TABLESTYLE')), 'Standard') ?? '').toUpperCase();
  // 쓰기는 그 판의 원본 그대로 쓰는 다중 지시선·표·밑그림이 있으면 그 스타일·정의를 빼지 않는다(725차 — io/dwg/writer/context.ts keepOld, 727차: DXF도 — io/dxf/wcontext.ts)
  const rawKept = (type: string): boolean => {
    for (const b of doc.blocks.values()) for (const e of b.entities) if (e.type === type && sameRaw(e)) return true;
    return false;
  };
  /** R12에서 빠지는 도면 변수 사전의 변수 이름(722차 — 머리말 변수와 함께 센다) */
  const lostVars: string[] = [];
  for (const o of doc.objects.values()) {
    if (r12) {
      const lost = o.type === 'DICTIONARYVAR' ? lostDocVar(o as GenericObject, keys) : null;
      if (lost) {
        lostVars.push(lost);
        continue;
      }
      const rec = r12Record(doc, o, keys);
      if (rec) {
        add(rec[0], rec[1]);
        continue;
      }
      // 새 도면에도 있는 것(사전·배치·자리 표시자·기본 축척)·프로그램이 스스로 두는 것과 Standard 스타일은 세지 않는다
      if (/^(DICTIONARY|ACDBDICTIONARYWDFLT|ACDBPLACEHOLDER|LAYOUT|DICTIONARYVAR|SORTENTSTABLE|CELLSTYLEMAP|RASTERVARIABLES|WIPEOUTVARIABLES|FIELDLIST|IMAGEDEF_REACTOR)$/.test(o.type)) continue;
      const name = (o as { name?: string }).name;
      if (o.type === 'SCALE' && FIRST_SCALE.test(name ?? '')) continue;
      if (/^(MLINESTYLE|MLEADERSTYLE|TABLESTYLE)$/.test(o.type) && (!name || tableKey(name) === 'STANDARD')) continue;
      drop(o.type);
      continue;
    }
    if (o.type === 'PLOTSETTINGS' && ver < 1018 && shaded((o as PlotSettingsObject).plot)) add('음영 플롯');
    if (o.type === 'MLINESTYLE' && (dxf || ver < 1018) && hasRgb((o as MLineStyleObject).elements)) add('트루컬러');
    // 다중 지시선 스타일은 R2007부터 — DXF·DWG 쓰기가 R2004·R2000에서 뺀다(725차: DWG도 다중 지시선을 나누므로 같게)
    if (ver < 1021 && o.type === 'MLEADERSTYLE' && tableKey((o as MLeaderStyleObject).name) !== 'STANDARD' && !rawKept('MULTILEADER')) drop(o.type);
    // 밑그림 정의는 PDF R2010부터·DWF·DGN R2007부터 — DXF·DWG 쓰기가 밑그림과 함께 뺀다(726차: DWG도, DWF·DGN 정의도 센다)
    if (ver < (o.type === 'PDFDEFINITION' ? 1024 : 1021) && /^(PDF|DWF|DGN)DEFINITION$/.test(o.type) && !rawKept(o.type.replace('DEFINITION', 'UNDERLAY'))) drop(o.type);
    // 표 스타일은 R2004부터(DXF 쓰기가 뺀다 — 724차: 전에는 사전 항목 경고가 「참고」로만 알렸다 · 725차: DWG 쓰기도 R2000에서 뺀다). 이름은 사전 항목이라 Standard(새 도면에도 있다)는 그 항목으로 가른다
    if (ver < 1018 && o.type === 'TABLESTYLE' && o.handle.toUpperCase() !== stdTableStyle && !rawKept('ACAD_TABLE')) drop(o.type);
  }

  // --- 치수 스타일 변수
  const dimvars: Record<string, number> = {};
  const fresh: Record<string, number> = {};
  const noDimVar = (k: string): boolean => {
    if (/^DIM(ALT)?MZ[FS]$/.test(k)) return dxf || ver < 1024;
    if (k === 'DIMTFILLCLR') return dxf || ver < 1021;
    if (k === 'DIMTXTDIRECTION') return ver < 1024;
    if (DIM_OLD_XDATA[k]) return r12;
    return r12 && R13_DIM.has(k);
  };
  for (const d of doc.dimStyles.values())
    for (const [k, v] of Object.entries(d.vars)) {
      if (!noDimVar(k)) continue;
      const base = /MZF$/.test(k) ? 100 : /MZS$/.test(k) ? '' : DIM_VAR_DEFAULTS[k];
      if (sameValue(v, base) || (/^DIML(TYPE|TEX[12])$/.test(k) && tableKey(String(v)) === 'BYBLOCK')) continue;
      dimvars[k] = (dimvars[k] ?? 0) + 1;
      // 새 미터 도면의 치수 스타일이 처음부터 가진 값(소수 자릿수·소수점 등)은 경고에는 세고 저장 전 확인에서는 묻지 않는다 — 새 도면을 R12로 저장할 때마다 묻게 된다
      if (sameValue(v, METRIC_HEADER[`$${k}`])) fresh[k] = (fresh[k] ?? 0) + 1;
    }

  // --- 머리말 변수
  const header: Record<string, number> = {};
  const have = new Set((r12 ? R12_HEADER_VARS.map((v) => v[0]) : HEADER_VARS.filter((v) => v[3] <= ver).map((v) => v[0])) as string[]);
  const metric = doc.header.get('$MEASUREMENT') === 1;
  const cur = dimStyleOf(doc, { dimStyle: String(doc.header.get('$DIMSTYLE') ?? '') });
  for (const [k, v] of doc.header) {
    if (have.has(k) || WRITER_VARS.test(k) || !(k in DEFAULT_HEADER)) continue;
    if (sameValue(v, DEFAULT_HEADER[k]) || (metric && sameValue(v, METRIC_HEADER[k]))) continue;
    // 현재 치수 변수가 현재 스타일 값 그대로면 스타일이 남긴다(빠지면 치수 스타일 변수로 센다)
    if (k.startsWith('$DIM') && cur && sameValue(v, cur.vars[k.slice(1)] as HeaderValue | undefined)) continue;
    header[k] = 1;
  }
  // 파일 밖 도면 변수(사전 없는 도면 — memoVarsForWrite가 R13 뒤 판에는 사전에 둔다): R12에는 자리가 없다(723차)
  if (r12 && doc.memoVars)
    for (const [n, v] of doc.memoVars) {
      const lost = readDictVar(doc, n) === undefined ? changedDocVar(n, v) : null;
      if (lost) lostVars.push(lost);
    }
  for (const n of lostVars) header[n] = 1;

  const out: ReadWarning[] = [];
  const push = (code: string, message: string, types: Record<string, number>, quiet?: Record<string, number>): void => {
    const count = Object.values(types).reduce((a, b) => a + b, 0);
    if (count) out.push({ code, message, count, detail: quiet && Object.keys(quiet).length ? { types, quiet } : { types } });
  };
  push('version.values_dropped', VALUES_DROPPED, values);
  push('version.dimvars_dropped', DIMVARS_DROPPED, dimvars, fresh);
  push('version.header_dropped', HEADER_DROPPED, header);
  push('version.objects_dropped', OBJECTS_DROPPED, objects);
  return out;
}

/** R13·R2000에 생긴 치수 변수(R12 DIMSTYLE에 자리가 없다 — core/dimvars.ts dimCodeMinVersion과 같은 코드) */
const R13_DIM = new Set(
  Object.entries(DIM_VAR_CODES)
    .filter(([c]) => {
      const code = Number(c);
      return code === 79 || code === 148 || code === 179 || (code >= 271 && code <= 289) || code === 340 || code === 341 || code === 371 || code === 372;
    })
    .map(([, name]) => name),
);
