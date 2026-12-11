/**
 * 헤더·클래스·객체를 읽어 CadDocument를 만든다.
 * 1단계: 객체 종류만 훑는다. 2단계: 표·사전 같은 비도형 객체. 3단계: 도형(이름은 이미 풀 수 있다).
 * 4단계: 블록마다 도형 순서를 맞추고 속성·정점을 부모에 붙인다.
 */
import {
  type AttribEntity,
  type BlockDef,
  type BlockRecord,
  type CadColor,
  type CadDocument,
  type CadObject,
  type DictionaryObject,
  type DimStyle,
  type GenericObject,
  type HeaderValue,
  type ImageEntity,
  type Layer,
  type Layout,
  type Linetype,
  type PlotSettings,
  type TableRecordBase,
  type TextStyle,
  type UcsRecord,
  type ViewRecord,
  type VPortRecord,
  type ViewportEntity,
  createDocument,
  tableKey,
} from '../../core/model';
import { finalizeDocument, ucsElevationOf, viewProjectionRead, viewRenderModeOf } from '../../core/finalize';
import { HandleMap } from '../../core/handlemap';
import { HandleSet } from '../../core/handleset';
import { PolyAccum } from '../../core/polyverts';
import { attachAcisWires } from '../acis';
import { warnShortClips } from '../xclipcheck';
import { acdsRecords } from './acds';
import { codepageToEncoding, decoderFor, dwgCodepageName } from '../../core/codepage';
import { warn, type DwgSections } from './container/types';
import { cmcToCad } from './color';
import { readClasses } from './classes';
import { readHeader } from './header';
import { readObjectMap } from './handles';
import { ObjectReader } from './objects/reader';
import { CONTROL_TYPES } from './objects/types';
import {
  type BlockHeaderRec,
  type ControlObject,
  type DimStyleRec,
  type LayerRec,
  type LtypeRec,
  type RecordCommon,
  type StyleRec,
  type UcsRec,
  type ViewRec,
  type VportRec,
  readBlockHeader,
  readControl,
  readDimStyle,
  readLayer,
  readLtype,
  readSimpleRecord,
  readStyle,
  readUcs,
  readView,
  readVport,
} from './objects/tables';
import {
  type LayoutRaw,
  type MLineStyleRaw,
  hex,
  readDictionary,
  readGenericObject,
  readGroup,
  readImageDef,
  readLayout,
  readMLeaderStyle,
  readMLineStyle,
  readPlotSettingsObject,
  readScale,
  readSortEnts,
  readSpatialFilter,
  readUnderlayDef,
  readXRecord,
} from './objects/nonentities';
import { type Names, type ParsedEntity, readEntity, xdataFromEed } from './objects/entities';
import { R2004, R2007, R2010 } from './version';
import { captureRaw, fingerprint } from './rawbody';
import { DIM_CTX } from './ctxcodec';
import { RAW_TAG_TYPES, decodeRawTags } from './objects/rawtags';
import { decodeTableStyleBody } from './objects/tableraw';
import { parseDimOverrides } from './xdata';
import { adoptSummaryInfo, parseSummaryInfo } from '../dwgprops';
import { leaderCount, leaderVertices, pack3 } from '../../core/flat3';
import { rawDimVars } from '../../edit/dim/vars';

/** 원본 본문을 남기는 도형 */
const RAW_TYPES = new Set(['UNKNOWN', 'REGION', '3DSOLID', 'BODY', 'SURFACE', 'PLANESURFACE', 'EXTRUDEDSURFACE', 'LOFTEDSURFACE', 'REVOLVEDSURFACE', 'SWEPTSURFACE', 'NURBSURFACE', 'OLE2FRAME', 'OLEFRAME', 'ACAD_TABLE', 'MULTILEADER', 'MESH']);

export interface BuildOptions {
  onProgress?: (fraction: number) => void;
  maxEntities?: number;
}

export function buildDocument(sec: DwgSections, opts: BuildOptions = {}): CadDocument {
  const ver = sec.ver;
  const doc = createDocument('dwg');
  doc.version = `AC${ver}`;
  doc.warnings = sec.warnings;
  if (sec.dataStore) doc.dwgDataStore = { version: `AC${ver}`, ...sec.dataStore };
  const warnings = doc.warnings;
  const codepage = dwgCodepageName(sec.codepage);
  doc.codepage = codepage;
  const decoder = decoderFor(codepageToEncoding(codepage));

  const header = readHeader(sec, decoder);
  doc.classes = readClasses(sec, decoder);
  const map = readObjectMap(sec);
  const or = new ObjectReader(sec.objects, ver, decoder, doc.classes);
  opts.onProgress?.(0.05);

  // 1단계: 종류 훑기(핸들 열쇠 모음은 HandleMap·HandleSet — 객체 수백만 개 도면에서 Map·Set 넣기가 읽기의 큰 몫이었다, 127차)
  const entityHandles: number[] = [];
  const objectHandles: number[] = [];
  const typeOf = new HandleMap<string>();
  const mapKeys = map.keys;
  const mapOffs = map.vals;
  for (let k = 0; k < mapKeys.length; k++) {
    const h = mapKeys[k]!;
    let info;
    try {
      info = or.peekType(mapOffs[k]!);
    } catch {
      info = null;
    }
    if (!info) {
      warn(warnings, 'dwg.object_skipped', '객체 위치가 잘못되어 건너뛰었습니다.');
      continue;
    }
    typeOf.set(h, info.typeName);
    if (info.isEntity) entityHandles.push(h);
    else objectHandles.push(h);
  }

  // 2단계: 비도형 객체
  const controls = new Map<number, ControlObject>();
  const layers = new Map<number, LayerRec>();
  const styles = new Map<number, StyleRec>();
  const ltypes = new Map<number, LtypeRec>();
  const dimstyles = new Map<number, DimStyleRec>();
  const blockHeaders = new Map<number, BlockHeaderRec>();
  const vports = new Map<number, VportRec>();
  const views = new Map<number, ViewRec>();
  const ucss = new Map<number, UcsRec>();
  const appids = new Map<number, RecordCommon>();
  const layoutsRaw: LayoutRaw[] = [];
  /** R2004+ 플롯 뷰 핸들을 지닌 플롯 설정(PLOTSETTINGS 객체·배치) — VIEW 표를 만든 뒤 이름으로 푼다(229차) */
  const plotViews: [PlotSettings, number][] = [];
  const mlineStyles = new Map<number, MLineStyleRaw>();
  const objects = new Map<string, CadObject>();
  const crcBad: Record<string, number> = {};
  const skipped: Record<string, number> = {};
  const skipSamples: { type: string; handle: string; error: string }[] = [];
  const skip = (t: string, h: number, e: unknown): void => {
    skipped[t] = (skipped[t] ?? 0) + 1;
    if (skipSamples.length < 8) skipSamples.push({ type: t, handle: hex(h), error: String(e) });
  };

  let done = 0;
  const total = map.size || 1;
  const progress = (): void => {
    done++;
    if (opts.onProgress && (done & 511) === 0) opts.onProgress(0.05 + 0.85 * (done / total));
  };

  // 객체 지도가 큰 객체 하나를 핸들 수만 개로 가리켜도 객체 구역을 몇 번씩 되읽지 않는다(정상 파일은 객체마다 한 번, 뒤로 미룬 것만 두 번)
  const readLimit = sec.objects.length * 8 * 3;
  let readBits = 0;
  const overRead = (): boolean => {
    if (readBits <= readLimit) return false;
    warn(warnings, 'dwg.object_repeat', '객체 지도가 같은 객체를 너무 여러 번 가리켜 나머지 객체를 읽지 않았습니다.');
    return true;
  };

  const deferred: number[] = [];
  // 비도형 객체의 확장 자료(앱 이름은 APPID를 다 읽은 뒤에 푼다)와 표 제어 객체의 머리
  const objEed = new Map<number, NonNullable<typeof or.h.eed>>();
  const controlMeta = new Map<number, { xdict: number; reactors: number[]; eed: typeof or.h.eed }>();
  const dbColors = new Map<number, CadColor>();
  for (const h of objectHandles) {
    progress();
    if (overRead()) break;
    const off = map.get(h)!;
    let t = typeOf.get(h)!;
    try {
      const oh = or.begin(off, h);
      readBits += oh.endBit - oh.startBit;
      if (!oh.crcOk) crcBad[t] = (crcBad[t] ?? 0) + 1;
      t = oh.typeName;
      if (oh.eed) objEed.set(h, oh.eed);
      if (CONTROL_TYPES.has(t)) {
        controls.set(h, readControl(or));
        controlMeta.set(h, { xdict: or.h.xdict, reactors: [...or.h.reactors], eed: or.h.eed });
        continue;
      }
      switch (t) {
        case 'LAYER':
          layers.set(h, withXData(readLayer(or), or));
          break;
        case 'STYLE':
          styles.set(h, withXData(readStyle(or), or));
          break;
        case 'LTYPE':
          ltypes.set(h, withXData(readLtype(or), or));
          break;
        case 'DIMSTYLE':
          dimstyles.set(h, withXData(readDimStyle(or), or));
          break;
        case 'BLOCK_HEADER':
          blockHeaders.set(h, withXData(readBlockHeader(or), or));
          break;
        case 'VPORT':
          vports.set(h, withXData(readVport(or), or));
          break;
        case 'VIEW':
          views.set(h, withXData(readView(or), or));
          break;
        case 'UCS':
          ucss.set(h, withXData(readUcs(or), or));
          break;
        case 'APPID':
          appids.set(h, withXData(readSimpleRecord(or), or));
          break;
        case 'VPENT_HEADER':
          readSimpleRecord(or);
          break;
        case 'DICTIONARY':
          objects.set(hex(h), readDictionary(or, false));
          break;
        case 'ACDBDICTIONARYWDFLT':
          objects.set(hex(h), readDictionary(or, true));
          break;
        case 'LAYOUT':
          layoutsRaw.push(readLayout(or));
          break;
        case 'PLOTSETTINGS': {
          const { obj, plotView } = readPlotSettingsObject(or);
          objects.set(hex(h), obj);
          if (plotView) plotViews.push([(obj as { plot: PlotSettings }).plot, plotView]);
          break;
        }
        case 'MLINESTYLE': {
          const m = readMLineStyle(or);
          mlineStyles.set(h, m);
          break;
        }
        case 'IMAGEDEF':
          objects.set(hex(h), readImageDef(or));
          break;
        case 'PDFDEFINITION':
        case 'DWFDEFINITION':
        case 'DGNDEFINITION':
          objects.set(hex(h), readUnderlayDef(or, t));
          break;
        case 'SORTENTSTABLE':
          objects.set(hex(h), readSortEnts(or));
          break;
        case 'GROUP':
          objects.set(hex(h), readGroup(or));
          break;
        case 'XRECORD':
          objects.set(hex(h), readXRecord(or));
          break;
        case 'SPATIAL_FILTER':
          objects.set(hex(h), readSpatialFilter(or));
          break;
        case 'MLEADERSTYLE':
          // 확장 자료의 앱 이름이 필요해 표를 다 읽은 뒤에 읽는다
          deferred.push(h);
          break;
        case 'TABLESTYLE':
          // 문자 스타일 이름이 필요해 표를 다 읽은 뒤에 읽는다
          deferred.push(h);
          break;
        case 'DBCOLOR': {
          or.commonObject();
          const color = cmcToCad(or.dat.CMC());
          dbColors.set(h, color);
          const o: GenericObject = { type: 'DBCOLOR', handle: hex(h), color };
          if (or.h.owner) o.owner = hex(or.h.owner);
          if (or.h.reactors.length) o.reactors = or.h.reactors.map(hex);
          if (or.h.xdict) o.xdict = hex(or.h.xdict);
          objects.set(hex(h), o);
          break;
        }
        case 'SCALE':
          objects.set(hex(h), readScale(or));
          break;
        default: {
          const o = readGenericObject(or) as GenericObject;
          if (t === 'DICTIONARYVAR') {
            // 하위 클래스 표지(DXF 참조서 DICTIONARYVAR — DXF에서 읽은 것·새로 만든 것과 같은 원본 태그, 237차), 정수(280)와 문자열(1)
            const schema = or.dat.RC();
            o.raw = [
              { code: 100, value: 'DictionaryVariables' },
              { code: 280, value: schema },
              { code: 1, value: or.dat.TV() },
            ];
          } else if (t === 'RASTERVARIABLES') {
            // 클래스 판(90), 테두리(70), 표시 품질(71), 단위(72)
            o.raw = [
              { code: 100, value: 'AcDbRasterVariables' },
              { code: 90, value: or.dat.BL() },
              { code: 70, value: or.dat.BS() },
              { code: 71, value: or.dat.BS() },
              { code: 72, value: or.dat.BS() },
            ];
          } else if (t === 'WIPEOUTVARIABLES') {
            // 테두리(70)
            o.raw = [
              { code: 100, value: 'AcDbWipeoutVariables' },
              { code: 70, value: or.dat.BS() },
            ];
          } else if (RAW_TAG_TYPES.has(t)) {
            // FIELD·FIELDLIST·DIMASSOC·문자 주석 축척 자료: DXF와 같은 원본 태그(objects/rawtags.ts)
            const dec = decodeRawTags(or, t);
            if (dec) {
              o.raw = dec.raw;
              if (dec.field) o.field = dec.field;
            }
          }
          // 해석하지 않는 객체: 같은 버전으로 쓸 때 되쓸 본문
          const raw = captureRaw(or, o);
          if (raw) o.dwgRaw = raw;
          objects.set(hex(h), o);
          break;
        }
      }
    } catch (e) {
      skip(t, h, e);
    }
  }

  // 익명 블록: 파일에는 "*D"처럼 접두만 있고, 읽을 때 블록 제어 목록의 순번을 붙인다.
  {
    const appName = new Map<number, string>();
    for (const [h, a] of appids) appName.set(h, a.name);
    const takenNames = new Set([...blockHeaders.values()].map((b) => b.name.toUpperCase()));
    // R13·R14는 이름을 대문자로 저장한다: R2000+ 표기로 맞춘다
    for (const rec of blockHeaders.values()) {
      if (/^\*model_space$/i.test(rec.name)) rec.name = '*Model_Space';
      // 이전 형식으로 저장한 동적 블록: 익명 *U 블록 + AcDbDynamicBlockTrueName 확장 자료(본래 이름)
      // (번호까지 저장된 *U12 같은 이름은 그대로 둔다: 다른 프로그램이 쓴 파일)
      else if (/^\*U$/i.test(rec.name)) {
        const eed = (rec as { eed?: { app: number; items: { code: number; value: unknown }[] }[] | null }).eed;
        const tn = eed?.find((x) => appName.get(x.app)?.toUpperCase() === 'ACDBDYNAMICBLOCKTRUENAME')?.items.find((i) => i.code === 1000)?.value;
        if (typeof tn === 'string' && tn && !takenNames.has(tn.toUpperCase())) {
          takenNames.add(tn.toUpperCase());
          rec.name = tn;

        }
      }
      else if (/^\*paper_space\d*$/i.test(rec.name)) rec.name = '*Paper_Space' + rec.name.slice(12);
    }
    const bctrl = controls.get(header.refs.blockControl);
    if (bctrl) {
      bctrl.entries.forEach((bh, i) => {
        const rec = blockHeaders.get(bh);
        if (rec && /^\*([A-Za-z]|paper_space)$/i.test(rec.name)) rec.name += String(i);
      });
    }
  }

  // 살아 있는 표 레코드(제어 객체 목록에 있는 것). 제어 객체가 없으면 전부.
  const live = (ctrl: number, recs: Map<number, unknown>): number[] => {
    const c = controls.get(ctrl);
    if (!c) return [...recs.keys()];
    const list = [...c.entries, ...c.extra].filter((x) => recs.has(x));
    const set = new Set(list);
    // 제어 목록에 빠진 레코드도 소유자가 같으면 붙인다
    for (const k of recs.keys()) if (!set.has(k) && (recs.get(k) as RecordCommon).owner === ctrl) list.push(k);
    return [...new Set(list)];
  };
  const refs = header.refs;

  // 이름 표
  const layerName = new Map<number, string>();
  for (const [h, l] of layers) layerName.set(h, l.name);
  const ltypeName = new Map<number, string>();
  for (const [h, l] of ltypes) ltypeName.set(h, l.name);
  const styleName = new Map<number, string>();
  for (const [h, s] of styles) styleName.set(h, s.name);
  const dimstyleName = new Map<number, string>();
  for (const [h, d] of dimstyles) dimstyleName.set(h, d.name);
  const blockName = new Map<number, string>();
  for (const [h, b] of blockHeaders) blockName.set(h, b.name);
  const appName = new Map<number, string>();
  for (const [h, a] of appids) appName.set(h, a.name);
  const mlsName = new Map<number, string>();
  for (const [h, m] of mlineStyles) mlsName.set(h, m.name);
  for (const h of deferred) {
    try {
      const oh = or.begin(map.get(h)!, h);
      const t = oh.typeName;
      if (t === 'MLEADERSTYLE') {
        const isNew = ver >= R2010 || !!oh.eed?.some((x) => appName.get(x.app)?.toUpperCase() === 'ACAD_MLEADERVER');
        const o = readMLeaderStyle(or, isNew);
        const raw = captureRaw(or, o);
        if (raw) o.dwgRaw = raw;
        objects.set(hex(h), o);
      } else if (t === 'TABLESTYLE') {
        // 테이블 스타일: DXF와 같은 원본 태그(objects/tableraw.ts). 풀지 못하면 원본 본문만
        const o = readGenericObject(or) as GenericObject;
        const tags = decodeTableStyleBody(or, (x) => styleName.get(x) ?? '');
        if (tags) o.raw = tags;
        const raw = captureRaw(or, o);
        if (raw) o.dwgRaw = raw;
        objects.set(hex(h), o);
      }
    } catch (e) {
      skip(typeOf.get(h) ?? '?', h, e);
    }
  }
  const names: Names = {
    layer: (h) => layerName.get(h) ?? '',
    ltype: (h) => ltypeName.get(h) ?? '',
    style: (h) => styleName.get(h) ?? (h ? '' : ''),
    dimstyle: (h) => dimstyleName.get(h) ?? '',
    block: (h) => blockName.get(h) ?? '',
    app: (h) => appName.get(h) ?? hex(h),
    mlinestyle: (h) => mlsName.get(h) ?? '',
    bookColor: (h) => dbColors.get(h),
  };

  // 표 → 문서
  for (const h of live(refs.layerControl, layers)) {
    const l = layers.get(h)!;
    const layer: Layer = {
      name: l.name,
      handle: hex(h),
      flags: l.flags,
      color: l.color,
      off: l.off,
      frozen: l.frozen,
      locked: l.locked,
      linetype: ltypeName.get(l.ltype) ?? 'Continuous',
      lineweight: l.lineweight,
      plot: l.plot,
      transparency: l.transparency,
    };
    if (l.plotStyle) layer.plotStyle = hex(l.plotStyle);
    applyRecordExtras(layer, l, names);
    if (layer.xdata) {
      const t = layerTransparency(layer.xdata);
      if (t !== undefined) layer.transparency = t;
      // 도면층 설명: AcAecLayerStandard 확장 자료의 두 번째 문자열
      const std = layer.xdata.find((x) => x.app.toUpperCase() === 'ACAECLAYERSTANDARD');
      const strs = std?.items.filter((i) => i.code === 1000).map((i) => String(i.value)) ?? [];
      if (strs.length >= 2 && strs[1]) layer.description = strs[1];
    }
    doc.layers.set(tableKey(l.name), layer);
  }
  for (const h of live(refs.ltypeControl, ltypes)) {
    const l = ltypes.get(h)!;
    const lt: Linetype = {
      name: l.name,
      handle: hex(h),
      flags: l.flags,
      description: l.description,
      patternLength: l.patternLength,
      elements: l.elements.map(({ shapeFile, ...el }) => (shapeFile ? { ...el, styleHandle: hex(shapeFile) } : el)),
    };
    applyRecordExtras(lt, l, names);
    doc.linetypes.set(tableKey(l.name), lt);
  }
  for (const h of live(refs.styleControl, styles)) {
    const s = styles.get(h)!;
    const ts: TextStyle = {
      name: s.name,
      handle: hex(h),
      flags: s.flags,
      height: s.height,
      widthFactor: s.widthFactor,
      oblique: s.oblique,
      generation: s.generation,
      lastHeight: s.lastHeight,
      font: s.font,
      bigFont: s.bigFont,
    };
    applyRecordExtras(ts, s, names);
    const acad = ts.xdata?.find((x) => x.app.toUpperCase() === 'ACAD');
    if (acad) {
      const fam = acad.items.find((i) => i.code === 1000);
      const fl = acad.items.find((i) => i.code === 1071);
      if (fam && typeof fam.value === 'string') ts.fontFamily = fam.value;
      if (fl && typeof fl.value === 'number') ts.fontFlags = fl.value;
    }
    // 이름 없는 쉐이프 파일 항목은 핸들로 구분한다(DXF 리더와 같은 키)
    doc.textStyles.set(tableKey(s.name) || `*SHAPE:${hex(h)}`, ts);
  }
  for (const h of live(refs.dimstyleControl, dimstyles)) {
    const d = dimstyles.get(h)!;
    const vars = { ...d.vars };
    for (const [k, hv] of Object.entries(d.handleVars)) {
      if (!hv) continue; // 비어 있으면 기본값(DXF처럼 변수를 두지 않는다)
      if (k === 'DIMTXSTY') vars[k] = styleName.get(hv) ?? '';
      else if (k.startsWith('DIMLTYPE') || k.startsWith('DIMLTEX')) vars[k] = ltypeName.get(hv) ?? '';
      else vars[k] = blockName.get(hv) ?? '';
    }
    const ds: DimStyle = { name: d.name, handle: hex(h), flags: d.flags, vars };
    applyRecordExtras(ds, d, names);
    doc.dimStyles.set(tableKey(d.name), ds);
  }
  for (const h of live(refs.vportControl, vports)) {
    const v = vports.get(h)!;
    const rec: VPortRecord = {
      name: v.name,
      handle: hex(h),
      flags: v.flags,
      lowerLeft: v.lowerLeft,
      upperRight: v.upperRight,
      center: v.center,
      snapBase: v.snapBase,
      snapSpacing: v.snapSpacing,
      gridSpacing: v.gridSpacing,
      viewDirection: v.direction,
      viewTarget: v.target,
      height: v.height,
      aspect: v.aspect,
      lensLength: v.lens,
      twist: v.twist,
      ...(v.snapStyle ? { snapStyle: v.snapStyle } : {}),
      ...(v.snapIsoPair ? { snapIsoPair: v.snapIsoPair } : {}),
    };
    applyRecordExtras(rec, v, names);
    doc.vports.push(rec);
  }
  for (const h of live(refs.viewControl, views)) {
    const v = views.get(h)!;
    const rec: ViewRecord = { name: v.name, handle: hex(h), flags: v.flags, center: v.center, width: v.width, height: v.height, viewDirection: v.direction, viewTarget: v.target, twist: v.twist };
    // 렌더 모드(232차): 참조서 범위 1~6만 둔다(0·범위 밖은 칸 없음 — 쓰기는 전처럼 0)
    const renderMode = viewRenderModeOf(v.renderMode);
    if (renderMode) rec.renderMode = renderMode;
    // 보기 모드·렌즈·앞뒤 자르기 묶음(233차): 넷 가운데 하나라도 기본(0·50·0·0)이 아닐 때만 둔다(범위 밖은 그 칸만 기본)
    const projection = v.projection && viewProjectionRead(v.projection);
    if (projection) rec.projection = projection;
    applyRecordExtras(rec, v, names);
    doc.views.set(tableKey(v.name), rec);
  }
  for (const h of live(refs.ucsControl, ucss)) {
    const u = ucss.get(h)!;
    const rec: UcsRecord = { name: u.name, handle: hex(h), flags: u.flags, origin: u.origin, xAxis: u.xAxis, yAxis: u.yAxis };
    // 고도(235차): 유한하고 0이 아닐 때만 둔다(0·유한하지 않은 값은 칸 없음 — 쓰기는 전처럼 0)
    const elevation = ucsElevationOf(u.elevation);
    if (elevation) rec.elevation = elevation;
    applyRecordExtras(rec, u, names);
    doc.ucs.set(tableKey(u.name), rec);
  }
  for (const h of live(refs.appidControl, appids)) {
    const a = appids.get(h)!;
    const rec: TableRecordBase = { name: a.name, handle: hex(h), flags: a.flags };
    applyRecordExtras(rec, a, names);
    doc.appIds.set(tableKey(a.name), rec);
  }

  // MLINESTYLE: 선종류 번호(R2018 이전)는 선종류 제어 목록 순서
  const ltCtrl = controls.get(refs.ltypeControl);
  for (const [h, m] of mlineStyles) {
    const { ltRefs, ...rest } = m;
    rest.elements = rest.elements.map((el, i) => {
      const ref = ltRefs[i];
      let name = 'ByLayer';
      if (ref) {
        if (ref.handle) name = ltypeName.get(ref.handle) ?? 'ByLayer';
        else if (ref.index === 32767 || ref.index < 0) name = ref.index === 32766 ? 'ByBlock' : 'ByLayer';
        else if (ltCtrl && ref.index < ltCtrl.entries.length) name = ltypeName.get(ltCtrl.entries[ref.index]) ?? 'ByLayer';
      }
      return { ...el, linetype: name };
    });
    objects.set(hex(h), rest);
  }

  // 3단계: 도형
  const parsed = new HandleMap<ParsedEntity>();
  const maxEnt = opts.maxEntities ?? Infinity;
  let entCount = 0;
  for (const h of entityHandles) {
    progress();
    if (entCount >= maxEnt) {
      warn(warnings, 'dwg.entity_limit', `도형이 ${maxEnt}개를 넘어 나머지는 읽지 않았습니다.`);
      break;
    }
    if (overRead()) break;
    const off = map.get(h)!;
    let t = typeOf.get(h)!;
    try {
      const oh = or.begin(off, h);
      readBits += oh.endBit - oh.startBit;
      t = oh.typeName;
      if (!oh.crcOk) crcBad[t] = (crcBad[t] ?? 0) + 1;
      const p = readEntity(or, names);
      // 모델이 일부만 담는 도형은 본문을 남긴다(같은 버전으로 쓸 때 되쓴다)
      if (p.entity && RAW_TYPES.has(p.entity.type)) {
        const raw = captureRaw(or, p.entity);
        if (raw) p.entity.dwgRaw = raw;
      }
      parsed.set(h, p);
      entCount++;
    } catch (e) {
      skip(t, h, e);
    }
  }
  {
    const n = Object.values(crcBad).reduce((a, b) => a + b, 0);
    if (n) warnings.push({ code: 'dwg.crc_mismatch', message: `객체 ${n}개의 CRC가 맞지 않습니다(내용은 그대로 읽었습니다).`, count: n, detail: { types: crcBad } });
  }

  // DSTYLE 재지정 — 694차: 공차도(AutoCAD DXF 참조 「Dimension Style Overrides」 — 치수·지시선·공차)
  for (const p of parsed.values()) {
    const e = p.entity;
    if (e && (e.type === 'DIMENSION' || e.type === 'LEADER' || e.type === 'TOLERANCE')) {
      const ov = parseDimOverrides(e.xdata);
      if (ov) e.overrides = ov;
    }
  }

  // IMAGE의 반응자(DXF 360 — DXF 참조서 IMAGE "Hard reference to imagedef_reactor object"): 반응자 객체의 소유자가 그 IMAGE다
  // (IMAGEDEF_REACTOR 330 "Object ID for associated image object"). DXF 리더는 360을 imageDefReactor로 읽고 DWG 쓰기는 IMAGE 본문에 그 반응자를 쓰는데,
  // DWG 리더가 비워 두어 DWG에서 연 이미지를 DWG로 다시 쓰면 반응자 참조가 0이 되고 DXF로 쓰면 원본 반응자를 버리고 새 핸들로 다시 만들었다(159차).
  // IMAGE 핸들 흐름의 배치(공개 근거 없음 — 155차)가 아니라 이미 읽은 반응자 객체의 소유자로 잇는다
  for (const o of objects.values()) {
    if (o.type !== 'IMAGEDEF_REACTOR' || !o.owner) continue;
    const e = parsed.get(parseInt(o.owner, 16))?.entity;
    if (e?.type === 'IMAGE' && !(e as ImageEntity).imageDefReactor) (e as ImageEntity).imageDefReactor = o.handle;
  }

  // LEADER 걸이선: DWG에는 걸이선 점이 없고 AutoCAD가 그릴 때(DXF로 쓸 때도) 덧붙인다.
  // 글·공차 주석이 있고 마지막 선분이 수평에서 15°보다 기울면 화살촉 크기만큼의 수평선을 넣는다.
  // 공차 주석(creation 1)도 같다(135차 — 같은 도면의 AutoCAD R2010 DWG·DXF 짝: DXF에 75 = 1과 끝점에서 DIMASZ만큼 떨어진 걸이선 점).
  for (const p of parsed.values()) {
    const e = p.entity;
    if (!e || e.type !== 'LEADER') continue;
    // R2010+는 글 상자 크기를 저장하지 않는다: 주석 MTEXT의 실제 범위로 채운다
    if (e.annotation && e.textHeight === 0 && e.textWidth === 0) {
      const ann = parsed.get(parseInt(e.annotation, 16));
      if (ann?.extents) {
        e.textHeight = ann.extents.height;
        e.textWidth = ann.extents.width;
      }
    }
    if ((e.creation !== 0 && e.creation !== 1) || !e.annotation || leaderCount(e) < 2) continue;
    const xd = e.horizontalDirection ?? { x: 1, y: 0, z: 0 };
    const lv = leaderVertices(e);
    const n = lv.length;
    const a = lv[n - 2]!;
    const bpt = lv[n - 1]!;
    const dx = bpt.x - a.x;
    const dy = bpt.y - a.y;
    const dz = bpt.z - a.z;
    const len = Math.hypot(dx, dy, dz);
    const xl = Math.hypot(xd.x, xd.y, xd.z);
    if (len < 1e-12 || xl < 1e-12) continue;
    const cos = Math.abs((dx * xd.x + dy * xd.y + dz * xd.z) / (len * xl));
    if (cos >= Math.cos((15 * Math.PI) / 180)) continue;
    // 693차 ⑨: 걸이선 길이(화살촉 크기)는 그림(render/build.ts 지시선 화살촉)과 같은 한 곳으로 — 스타일 고르기 `dimStyleOf`(빈 이름·풀리지
    // 않는 스타일 핸들 → Standard → STANDARD)·채우기 `filledDimVars`(스타일이 없으면 머리말 $DIM… → 처음 값)·재지정(41·40). 전에는 이름만
    // 보아 다른 프로그램 DWG의 풀리지 않는 핸들(다시 읽은 이름이 빈 글)이면 0.18·1이었다(그림은 STANDARD 화살 — 근거 원칙: 같은 셈 한 곳).
    // ⑩: 지시선 하위 스타일(이름$7)이 있으면 그 값 — ObjectARX 「Dimension Style Families」: $7은 지시선 하위 스타일, 「The parent dimStyle is
    // used unless a child exists」. 그림은 이미 subtype 'LEADER'로 하위 스타일을 본다 — 전에는 걸이선만 부모 화살 크기였다
    const v = rawDimVars(doc, { dimStyle: e.dimStyle, overrides: e.overrides, xdata: e.xdata, subtype: 'LEADER' });
    const asz = Number(v.DIMASZ ?? 0.18);
    let sc = Number(v.DIMSCALE ?? 1);
    if (!sc) sc = 1;
    const L = asz * sc;
    if (!(L > 0)) continue;
    const sgn = e.hooklineDirection ? 1 : -1;
    lv.splice(n - 1, 0, { x: bpt.x + (sgn * L * xd.x) / xl, y: bpt.y + (sgn * L * xd.y) / xl, z: bpt.z + (sgn * L * xd.z) / xl });
    e.verts = pack3(lv);
    e.hookline = true;
  }

  // 4단계: 블록
  const used = new HandleSet();
  const childList = (p: ParsedEntity): number[] => {
    if (p.children) return p.children;
    const out: number[] = [];
    if (!p.firstChild) return out;
    let cur = p.firstChild;
    const seen = new Set<number>();
    for (let guard = 0; guard < 1000000 && cur && !seen.has(cur); guard++) {
      seen.add(cur);
      out.push(cur);
      if (cur === p.lastChild) break;
      const c = parsed.get(cur);
      if (!c) break;
      cur = c.next;
    }
    return out;
  };
  const attach = (p: ParsedEntity): void => {
    const e = p.entity;
    if (!e) return;
    if (e.type === 'INSERT') {
      // 같은 속성을 되풀이해 가리켜도 한 번만(한 객체가 속성 목록에 두 번 들면 고치기·저장이 같은 핸들을 두 번 다룬다)
      const seen = new Set<number>();
      for (const ch of childList(p)) {
        const c = parsed.get(ch);
        used.add(ch);
        if (seen.has(ch)) continue;
        seen.add(ch);
        if (c && c.entity && c.kind === 'attrib') e.attribs.push(c.entity as AttribEntity);
      }
    } else if (e.type === 'POLYLINE') {
      const acc = new PolyAccum();
      for (const ch of childList(p)) {
        const c = parsed.get(ch);
        used.add(ch);
        // 2D 정점의 Z는 파일 값 그대로 둔다(그릴 때는 폴리선 고도를 쓴다 — AutoCAD가 같은 도면을 DXF로 쓸 때도 정점 Z를 그대로 적는다)
        const v = c?.vertex;
        if (v) acc.add(v.location.x, v.location.y, v.location.z, v.bulge, v.startWidth, v.endWidth, v.flags, v.tangent, v.faceIndices);
      }
      Object.assign(e, acc.finish());
    }
    if (p.seqend) used.add(p.seqend);
  };

  const blockOrder = live(refs.blockControl, blockHeaders);
  let vpCounter = 0;
  // 블록에 넣은 도형. 블록 목록이 같은 도형을 되풀이해 가리키면(같은 블록이든 다른 블록이든) 처음 한 번만 넣는다:
  // 되풀이마다 폴리선 정점을 다시 모으고 같은 객체를 다시 그려 되풀이 수 × 정점 수였다(DWG 36KB가 선분 400만 개)
  const placed = new HandleSet();
  let repeated = 0;
  for (const bh of blockOrder) {
    const rec = blockHeaders.get(bh)!;
    const blk = parsed.get(rec.blockEntity);
    vpCounter = 0;
    const def: BlockDef = {
      name: rec.name,
      handle: hex(rec.blockEntity),
      recordHandle: hex(bh),
      basePoint: rec.basePoint,
      // 모형·배치 공간 블록은 DXF처럼 플래그 0
      flags: /^\*(model|paper)_space/i.test(rec.name) ? 0 : rec.flags,
      entities: [],
    };
    if (rec.xrefPath) def.xrefPath = rec.xrefPath;
    if (rec.unloaded && (rec.isXref || rec.isOverlaid)) def.xrefUnloaded = true;
    if (rec.description) def.description = rec.description;
    if (blk?.layer) def.layer = blk.layer;
    if (rec.endBlk) def.endHandle = hex(rec.endBlk);
    used.add(rec.blockEntity);
    used.add(rec.endBlk);
    let list: number[];
    if (rec.owned) list = rec.owned;
    else {
      list = [];
      let cur = rec.firstEntity;
      const seen = new Set<number>();
      for (let guard = 0; guard < 10000000 && cur && !seen.has(cur); guard++) {
        seen.add(cur);
        list.push(cur);
        if (cur === rec.lastEntity) break;
        const p = parsed.get(cur);
        if (!p) {
          // 연결이 끊긴 곳: 핸들 순서로 다음 도형을 찾는다
          break;
        }
        cur = p.next;
      }
    }
    for (const h of list) {
      const p = parsed.get(h);
      if (!p) continue;
      used.add(h);
      if (p.kind !== 'entity' || !p.entity) continue;
      if (placed.has(h)) {
        repeated++;
        continue;
      }
      placed.add(h);
      attach(p);
      if (p.entity.type === 'VIEWPORT') {
        // 배치마다 1부터(1 = 용지 전체 뷰포트). 상태(68)도 같은 쌓임 순서로 둔다
        const vp = p.entity as ViewportEntity;
        vp.id = ++vpCounter;
        vp.status = vp.id;
      }
      def.entities.push(p.entity);
    }
    doc.blocks.set(tableKey(rec.name), def);
    const br: BlockRecord = {
      name: rec.name,
      handle: hex(bh),
      flags: 0, // DXF BLOCK_RECORD에는 70 플래그가 없다(블록 플래그는 BlockDef.flags)
      insertUnits: rec.insertUnits,
      explodable: rec.explodable,
      scalable: rec.scalable,
    };
    if (rec.layout) br.layout = hex(rec.layout);
    applyRecordExtras(br, rec, names);
    doc.blockRecords.set(tableKey(rec.name), br);
  }

  if (repeated) warn(warnings, 'dwg.repeated_entities', `블록 목록이 이미 넣은 도형을 다시 가리킨 ${repeated}곳은 건너뛰었습니다.`, { count: repeated });

  // 블록 목록에 들지 않은 도형: 소유자 블록이 있으면 뒤에 붙인다
  let orphans = 0;
  const byHandle = new Map<number, BlockDef>();
  for (const bh of blockOrder) {
    const rec = blockHeaders.get(bh)!;
    const d = doc.blocks.get(tableKey(rec.name));
    if (d) byHandle.set(bh, d);
  }
  for (let k = 0; k < parsed.keys.length; k++) {
    const h = parsed.keys[k]!;
    const p = parsed.vals[k]!;
    if (used.has(h) || p.kind !== 'entity' || !p.entity) continue;
    const d = byHandle.get(p.owner);
    if (d && sec.ver < R2004) {
      attach(p);
      d.entities.push(p.entity);
      used.add(h);
    } else orphans++;
  }
  if (orphans) warn(warnings, 'dwg.orphan_entities', `블록에 속하지 않은 도형 ${orphans}개를 버렸습니다.`, { count: orphans });

  // 배치
  for (const lr of layoutsRaw) {
    const bname = blockName.get(lr.blockRecord) ?? '';
    if (!bname) continue;
    const lay: Layout = {
      name: lr.name,
      handle: hex(lr.handle),
      tabOrder: lr.tabOrder,
      blockRecord: hex(lr.blockRecord),
      blockName: bname,
      flags: lr.flags,
      limitsMin: lr.limitsMin,
      limitsMax: lr.limitsMax,
      insertionBase: lr.insertionBase,
      extMin: lr.extMin,
      extMax: lr.extMax,
      elevation: lr.elevation,
      ucsOrigin: lr.ucsOrigin,
      ucsXAxis: lr.ucsXAxis,
      ucsYAxis: lr.ucsYAxis,
      plot: lr.plot,
    };
    if (lr.viewport) lay.viewport = hex(lr.viewport);
    if (lr.plotView) plotViews.push([lay.plot, lr.plotView]);
    doc.layouts.push(lay);
    const lo = { type: 'LAYOUT', handle: hex(lr.handle), owner: hex(lr.owner), layout: lay } as CadObject;
    if (lr.xdict) lo.xdict = hex(lr.xdict);
    if (lr.reactors.length) lo.reactors = lr.reactors.map(hex);
    objects.set(hex(lr.handle), lo);
  }
  // 플롯 뷰(R2004+ VIEW 레코드 핸들 — 229차): 살아 있는 VIEW 레코드(doc.views)면 그 이름을 둔다. 못 풀면 전처럼 칸 없음
  if (plotViews.length) {
    const viewName = new Map<string, string>();
    for (const v of doc.views.values()) viewName.set(v.handle, v.name);
    for (const [p, h] of plotViews) {
      const n = viewName.get(hex(h));
      if (n) p.plotViewName = n;
    }
  }

  // 배치 블록의 도형은 DXF처럼 종이 공간(67)으로 표시한다
  for (const lay of doc.layouts) {
    if (tableKey(lay.blockName) === '*MODEL_SPACE') continue;
    const blk = doc.blocks.get(tableKey(lay.blockName));
    if (blk) {
      for (const e of blk.entities) {
        e.paperSpace = true;
        if (e.type === 'INSERT') for (const a of e.attribs) a.paperSpace = true;
      }
    }
  }
  // 비도형 객체의 확장 자료
  for (const [h, eed] of objEed) {
    const o = objects.get(hex(h));
    if (o && !o.xdata) {
      const xd = xdataFromEed(eed, names);
      if (xd) o.xdata = xd;
    }
  }
  doc.objects = objects;
  // 주석 축척 치수 레코드의 블록(DXF 2): 푼 핸들을 블록 이름으로(ctxcodec.ts). 원본 본문 지문도 다시 잰다
  for (const o of objects.values()) {
    if (!DIM_CTX[o.type]) continue;
    const g = o as GenericObject;
    const t = g.raw?.find((x) => x.code === 2);
    if (!t) continue;
    t.value = blockName.get(parseInt(String(t.value), 16) || 0) ?? '';
    if (g.dwgRaw) g.dwgRaw.fingerprint = fingerprint(g);
  }
  // 표 머리(제어 객체): DWG로 다시 쓸 때 핸들·확장 사전을 잇는다
  {
    const heads = new Map<string, { handle: string; xdict?: string; reactors?: string[]; xdata?: ReturnType<typeof xdataFromEed> }>();
    const pairs: [string, number][] = [
      ['BLOCK_RECORD', refs.blockControl],
      ['LAYER', refs.layerControl],
      ['STYLE', refs.styleControl],
      ['LTYPE', refs.ltypeControl],
      ['VIEW', refs.viewControl],
      ['UCS', refs.ucsControl],
      ['VPORT', refs.vportControl],
      ['APPID', refs.appidControl],
      ['DIMSTYLE', refs.dimstyleControl],
    ];
    for (const [name, h] of pairs) {
      const m = controlMeta.get(h);
      if (!m) continue;
      const head: { handle: string; xdict?: string; reactors?: string[]; xdata?: ReturnType<typeof xdataFromEed> } = { handle: hex(h) };
      if (m.xdict) head.xdict = hex(m.xdict);
      if (m.reactors.length) head.reactors = m.reactors.map(hex);
      const xd = xdataFromEed(m.eed, names);
      if (xd) head.xdata = xd;
      heads.set(name, head);
    }
    if (heads.size) doc.tableHeads = heads as CadDocument['tableHeads'];
  }
  if (refs.namedObjDict) doc.rootDictionary = hex(refs.namedObjDict);

  // 헤더 변수
  fillHeader(doc, sec, header, { layerName, ltypeName, styleName, dimstyleName, blockName, mlsName, ucsName: new Map([...ucss].map(([h, u]) => [h, u.name])) });

  {
    const n = Object.values(skipped).reduce((a, b) => a + b, 0);
    if (n) warnings.push({ code: 'dwg.object_skipped', message: `객체 ${n}개를 읽지 못해 건너뛰었습니다.`, count: n, detail: { types: skipped, samples: skipSamples } });
  }
  // 점이 둘보다 적은 블록 자르기 경계(그리기가 자르기를 버려 블록 전체가 보임)를 알린다(513차)
  warnShortClips(doc);
  opts.onProgress?.(0.95);
  finalizeDocument(doc);
  opts.onProgress?.(1);
  // R2013+ ACIS 객체의 모서리 선: 자료 저장소(AcDsPrototype_1b)의 SAB에서
  if (sec.dataStore?.data.length) {
    attachAcisWires(doc, acdsRecords(sec.dataStore.data));
    // 원본 본문 지문은 붙인 모서리 선까지 넣어 다시 잰다: 그대로면 원본을 되쓰고, 옮기거나 고치면 되쓰지 않는다(R2000~R2010은 읽을 때 이미 들어 있다)
    for (const b of doc.blocks.values()) for (const e of b.entities) if (e.dwgRaw && (e as { wires?: unknown }).wires) e.dwgRaw.fingerprint = fingerprint(e);
  }
  return doc;
}

/** 표 레코드 확장 자료·확장 사전 */
function applyRecordExtras(target: { xdata?: TableRecordBase['xdata']; xdict?: string }, rec: RecordCommon & { eed?: unknown }, names: Names): void {
  const eed = (rec as { eed?: Parameters<typeof xdataFromEed>[0] }).eed;
  const xd = xdataFromEed(eed ?? null, names);
  if (xd) target.xdata = xd;
  if (rec.xdict) target.xdict = hex(rec.xdict);
}

function withXData<T extends RecordCommon>(rec: T, or: ObjectReader): T {
  (rec as T & { eed?: unknown }).eed = or.h.eed;
  return rec;
}

/** 도면층 투명도(확장 자료 AcCmTransparency) */
function layerTransparency(xdata: NonNullable<Layer['xdata']>): number | undefined {
  const x = xdata.find((d) => d.app.toUpperCase() === 'ACCMTRANSPARENCY');
  const v = x?.items.find((i) => i.code === 1071)?.value;
  if (typeof v !== 'number') return undefined;
  const kind = (v >>> 24) & 0xff;
  if (kind >= 2) return v & 0xff;
  return undefined;
}

interface HeaderNames {
  layerName: Map<number, string>;
  ltypeName: Map<number, string>;
  styleName: Map<number, string>;
  dimstyleName: Map<number, string>;
  blockName: Map<number, string>;
  mlsName: Map<number, string>;
  ucsName: Map<number, string>;
}

function fillHeader(doc: CadDocument, sec: DwgSections, header: ReturnType<typeof readHeader>, n: HeaderNames): void {
  const hv = doc.header;
  hv.set('$ACADVER', doc.version);
  hv.set('$DWGCODEPAGE', doc.codepage);
  for (const [k, v] of header.vars) hv.set(k, v as HeaderValue);
  const name = (m: Map<number, string>, k: string, def = '') => {
    const h = header.handleVars.get(k);
    if (h === undefined) return;
    hv.set(k, m.get(h) ?? def);
  };
  name(n.layerName, '$CLAYER', '0');
  name(n.styleName, '$TEXTSTYLE', 'Standard');
  {
    const h = header.handleVars.get('$CELTYPE');
    if (h !== undefined) hv.set('$CELTYPE', n.ltypeName.get(h) ?? 'ByLayer');
  }
  name(n.dimstyleName, '$DIMSTYLE', 'Standard');
  // 다중선 스타일 이름은 ACAD_MLINESTYLE 사전의 항목 이름(객체 이름은 대문자일 수 있다)
  {
    const h = header.handleVars.get('$CMLSTYLE');
    if (h !== undefined) {
      const dict = doc.objects.get(hex(header.refs.mlineStyleDict));
      let nm: string | undefined;
      if (dict && dict.type === 'DICTIONARY') {
        for (const [k, v] of (dict as DictionaryObject).entries) if (v === hex(h)) nm = k;
      }
      hv.set('$CMLSTYLE', nm ?? n.mlsName.get(h) ?? 'Standard');
    }
  }
  for (const k of ['$UCSNAME', '$PUCSNAME', '$UCSBASE', '$PUCSBASE', '$UCSORTHOREF', '$PUCSORTHOREF']) name(n.ucsName, k);
  name(n.styleName, '$DIMTXSTY', 'Standard');
  // 화살촉 블록 이름은 DXF 헤더처럼 앞의 밑줄을 뺀다(_BoxBlank → BoxBlank)
  for (const k of ['$DIMBLK', '$DIMBLK1', '$DIMBLK2', '$DIMLDRBLK']) {
    name(n.blockName, k);
    const v = hv.get(k);
    if (typeof v === 'string' && v.startsWith('_')) hv.set(k, v.slice(1));
  }
  for (const k of ['$DIMLTYPE', '$DIMLTEX1', '$DIMLTEX2']) name(n.ltypeName, k);
  hv.delete('$_CVPORT_ENT');
  // AcDb:SummaryInfo(R2004+): 제목·주제·작성자·키워드·주석·마지막 저장자·수정 번호·하이퍼링크 기준·사용자 정의 특성.
  // 모델은 DXF처럼 DWGPROPS XRECORD에 둔다(../dwgprops.ts) — 다시 저장해도 남고 DWGPROPS로 고칠 수 있다
  const si = sec.summaryInfo;
  if (si && si.length > 2) {
    try {
      const dec = decoderFor(codepageToEncoding(doc.codepage));
      adoptSummaryInfo(doc, parseSummaryInfo(si, sec.ver >= R2007, (b) => dec.decode(b)));
    } catch {
      // 선택 정보
    }
  }
  // MEASUREMENT: AcDb:Template(R2004+) 또는 R2000 이하 다섯째 위치 자료
  const t = sec.template;
  if (t && t.length >= 4) {
    const dv = new DataView(t.buffer, t.byteOffset, t.byteLength);
    // 설명 문자열 길이(R2007+는 UTF-16 글자 수) 뒤에 MEASUREMENT
    const n0 = dv.getInt16(0, true) * (sec.ver >= R2007 ? 2 : 1);
    let m: number | undefined;
    if (n0 >= 0 && 2 + n0 + 2 <= t.length) m = dv.getUint16(2 + n0, true);
    if (m === 0 || m === 1) hv.set('$MEASUREMENT', m);
  }
}
