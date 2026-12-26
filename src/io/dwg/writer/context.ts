/**
 * DWG 쓰기 준비: 무엇을 어떤 핸들로 쓸지 먼저 정한다(문서는 바꾸지 않는다).
 * - 문서의 핸들을 그대로 쓰고, 없거나 겹치는 것만 가장 큰 핸들 뒤에서 새로 준다.
 * - DWG에 꼭 있어야 하는데 모델에 없는 것(표 제어 객체, 블록 레코드·BLOCK·ENDBLK, 정점·SEQEND,
 *   필수 표 항목, 루트 사전과 필수 사전, 배치, 다중선 스타일 Standard, 플롯 스타일 Normal)을 만든다.
 * - 쓸 객체의 핸들을 live에 모은다. 다른 객체를 가리키는 핸들은 live에 있을 때만 쓴다.
 */
import type {
  AcisEntity,
  BlockDef,
  BlockRecord,
  CadColor,
  CadDocument,
  CadObject,
  DictionaryObject,
  DimStyle,
  DwgRawBody,
  Entity,
  GenericObject,
  GroupObject,
  Layer,
  Layout,
  LayoutObject,
  Linetype,
  MLineStyleObject,
  PolylineEntity,
  ReadWarning,
  ShapeEntity,
  TableRecordBase,
  TextStyle,
  UcsRecord,
  ViewRecord,
  VPortRecord,
  XData,
} from '../../../core/model';
import { pushAll } from '../../../core/arrays';
import { groupReactorMap } from '../../groupreactors';
import { layerXData, styleXData } from '../../recxdata';
import { MODEL_SPACE, PAPER_SPACE, tableKey } from '../../../core/model';
import { defaultLayout } from '../../../core/finalize';
import { DIM_VAR_DEFAULTS } from '../../../core/dimvars';
import { HEADER_VARS } from '../../dxf/headervars';
import { codepageToEncoding, decoderFor, dwgCodepageName } from '../../../core/codepage';
import { proxyEntities } from '../../../edit/geom/proxygeom';
import { type MLeaderNames, blockInsert, explodeMLeaderWith, meshPolyface, mleaderNames, unwritable } from '../../mlexplode';
import { missingArrowBlocks } from '../../../edit/dim/arrows';
import { packPoly, polyCount } from '../../../core/polyverts';
import { fingerprint } from '../rawbody';
import { R2000, R2004, R2007, R2010, R2018 } from '../version';
import { dxfSatText, encodeSatBytes, satVersion } from '../../acis';
import { ClassTable } from './classes';
import { type TextEncoderCp, encoderFor } from './codepage';
import { HandleSet } from '../../../core/handleset';
import { parseHandle, warnOnce } from './util';
import { CTX_TYPES } from '../ctxcodec';
import { DYN_TYPES } from '../dyncodec';
import { ASSOC_DWG_TYPES } from '../assoccodec';
import { rawObjectOk } from './rawobjects';
import { arrayRecordXData, hasAcadArrays } from './assocarray';
import type { TextEngine } from '../../../text/layout';
import type { ShxLibrary } from '../../../text/shx';
import { COLUMNS_DROPPED, COLUMNS_MERGED, columnsForR2018, linkColumnHead, splitColumnsForLegacy } from '../../mtextcols';

export type TableName = 'BLOCK_RECORD' | 'LAYER' | 'STYLE' | 'LTYPE' | 'VIEW' | 'UCS' | 'VPORT' | 'APPID' | 'DIMSTYLE' | 'VPENT';

export interface PRec<T> {
  rec: T;
  h: number;
}

export interface PEnt {
  e: Entity;
  h: number;
  /** 원본 본문을 그대로 쓴다 */
  raw?: DwgRawBody;
  /** ACAD_TABLE을 블록 참조로 바꿔 쓴다(행·열이 없는 표) */
  asInsert?: boolean;
  /** ACAD_TABLE을 모델 값으로 쓴다(R2010+ 새 배치, 그 전 옛 배치) */
  table?: boolean;
  /** MPOLYGON을 HATCH로 쓴다 */
  asHatch?: boolean;
  /** POLYLINE 정점 핸들, INSERT 속성 핸들 */
  subs?: number[];
  seqend?: number;
  /** R2000에 ACIS 객체로 쓸 SAT(판 1 자료 바이트, 감춘 것) */
  acisSat?: Uint8Array;
  /** 이것을 낸 문서 객체(729차 — 나누거나 바꾼 것도 원래 객체로, WCtx.gone) */
  src?: Entity;
}

const ACIS_ENTITIES = new Set(['REGION', '3DSOLID', 'BODY', 'SURFACE', 'PLANESURFACE', 'EXTRUDEDSURFACE', 'LOFTEDSURFACE', 'REVOLVEDSURFACE', 'SWEPTSURFACE', 'NURBSURFACE']);

/**
 * R2000 DWG에 ACIS 객체로 쓸 SAT(감춘 바이트). AutoCAD R2000 파일처럼 판 1(SAT 글) 자료를 담는다 — 판 7.0 이하 SAT만
 * (DWG R2000에서 읽은 SAT, DXF R2000~R2010의 SAT 원본 태그 중 R2000이 담는 판). R2004+ DWG는 SAB(판 2·자료 저장소)라 쓰지 않는다
 */
function satForR2000(e: Entity): Uint8Array | null {
  if (e.type !== 'REGION' && e.type !== '3DSOLID' && e.type !== 'BODY') return null;
  const a = e as AcisEntity;
  let text = a.sat ?? null;
  if (!text && Array.isArray(a.raw) && a.rawVersion && Number(a.rawVersion.slice(2)) <= 1024) text = dxfSatText(a.raw);
  if (!text) return null;
  const v = satVersion(text);
  if (!(v >= 400 && v <= 700)) return null;
  return encodeSatBytes(text);
}

/** 쉐이프 파일(SHX)에서 번호를 찾지 못해 뺀 쉐이프의 경고 글(731차) */
const SHAPE_NUMBER_UNKNOWN = '쉐이프 파일(SHX)에서 쉐이프 번호를 찾지 못해 SHAPE를 쓰지 않았습니다.';

/**
 * 731차: 이름만 있는 쉐이프(DXF에서 읽음 — DXF SHAPE는 이름(2)만 적는다)의 쉐이프 번호와 그 쉐이프 파일 스타일.
 * DWG SHAPE에는 이름 칸이 없고 쉐이프 파일 안 번호와 쉐이프 파일 스타일 핸들만 있어, 이름 → 번호를 쉐이프 파일에서 찾아야 한다
 * (FME 「AutoCAD DWG/DXF Writer — Shapes」: DWG로 쓸 때는 쉐이프 파일에서 번호를 찾고, DXF는 이름과 쉐이프 파일 이름이면 된다).
 * 쉐이프의 스타일 핸들이 가리키는 쉐이프 파일 먼저, 그다음 도면의 쉐이프 파일 스타일(플래그 1) 차례로 불러온 SHX에서 찾는다(이름은 화면 render/build.ts findShape처럼 대소문자 무시).
 * 불러온 SHX가 없거나 도면의 쉐이프 파일에 그 이름이 없으면 null
 */
function shapeByName(doc: CadDocument, lib: ShxLibrary | null | undefined, e: ShapeEntity): { num: number; style: TextStyle } | null {
  if (!lib?.size) return null;
  const want = e.name.toUpperCase();
  const sh = e.styleHandle?.toUpperCase();
  const all = [...doc.textStyles.values()].filter((s) => (s.flags & 1) !== 0);
  const own = sh ? all.filter((s) => s.handle?.toUpperCase() === sh) : [];
  for (const s of [...own, ...all]) {
    const f = lib.get(s.font);
    if (f?.kind !== 'shapes') continue;
    for (const [n, name] of f.names) if (n > 0 && name.toUpperCase() === want) return { num: n, style: s };
  }
  return null;
}

/** ACIS 객체의 모서리 선(와이어) → 3D 폴리선(DXF 쓰기와 같다 — 보이는 모양은 남긴다) */
function acisWirePolylines(e: Entity): PolylineEntity[] {
  const wires = ((e as AcisEntity).wires ?? []).filter((w) => w.length >= 2);
  return wires.map((w, i) => {
    const p: PolylineEntity = {
      type: 'POLYLINE',
      handle: i === 0 ? e.handle : '',
      owner: e.owner,
      layer: e.layer,
      linetype: e.linetype,
      color: e.color,
      lineweight: e.lineweight,
      ltscale: e.ltscale,
      transparency: e.transparency,
      kind: '3d',
      flags: 8,
      ...packPoly(w.map((q) => ({ location: { x: q.x, y: q.y, z: q.z }, bulge: 0, startWidth: 0, endWidth: 0, flags: 32 }))),
      elevation: 0,
      defaultStartWidth: 0,
      defaultEndWidth: 0,
      mCount: 0,
      nCount: 0,
      mDensity: 0,
      nDensity: 0,
      smoothType: 0,
    };
    if (e.invisible) p.invisible = true;
    return p;
  });
}

export interface PBlock {
  key: string;
  name: string;
  def: BlockDef;
  rec: BlockRecord;
  recH: number;
  beginH: number;
  endH: number;
  /** 도형의 entmode: 2 모형, 1 활성 종이 공간, 0 그 밖의 블록 */
  mode: number;
  layoutH: number;
  ents: PEnt[];
}

export interface PObj {
  o: CadObject;
  h: number;
  raw?: DwgRawBody;
}

export interface PLayout {
  lay: Layout;
  h: number;
  /** 원래 LAYOUT 객체(확장 사전·반응자) */
  obj?: LayoutObject;
}

/** 원본 본문만 있으면 쓸 수 있는 도형 */
const RAW_ONLY_ENTITIES = new Set(['UNKNOWN', 'REGION', '3DSOLID', 'BODY', 'SURFACE', 'PLANESURFACE', 'EXTRUDEDSURFACE', 'LOFTEDSURFACE', 'REVOLVEDSURFACE', 'SWEPTSURFACE', 'NURBSURFACE', 'OLE2FRAME', 'OLEFRAME']);

/** 그 종류가 생긴 판 — 그 전 판에는 DXF 쓰기처럼 바꾸거나 뺀다(726차 — WCtx.olderForm). 0 = 모든 판에 있다 */
function kindSince(e: Entity): number {
  switch (e.type) {
    case 'SPLINE':
      return e.helix ? R2007 : 0;
    case 'MESH':
    case 'PDFUNDERLAY':
      return R2010;
    case 'DWFUNDERLAY':
    case 'DGNUNDERLAY':
      return R2007;
    case 'DIMENSION':
      return e.subtype ? R2004 : 0;
  }
  return 0;
}

/** 모델 값으로 쓸 수 있는 객체 */
const NATIVE_OBJECTS = new Set([
  'DICTIONARY',
  'ACDBDICTIONARYWDFLT',
  'PLOTSETTINGS',
  'MLINESTYLE',
  'IMAGEDEF',
  'PDFDEFINITION',
  'DWFDEFINITION',
  'DGNDEFINITION',
  'SORTENTSTABLE',
  'GROUP',
  'XRECORD',
  'SPATIAL_FILTER',
  'MLEADERSTYLE',
  'SCALE',
  'DBCOLOR',
  'DICTIONARYVAR',
  'ACDBPLACEHOLDER',
  'IMAGEDEF_REACTOR',
  'RASTERVARIABLES',
  'WIPEOUTVARIABLES',
  'FIELD',
  'FIELDLIST',
  'DIMASSOC',
  'TABLESTYLE',
  ...CTX_TYPES.keys(),
  ...DYN_TYPES,
  ...ASSOC_DWG_TYPES,
]);

/** 원본 본문이 없으면 조용히 빼는 객체: 표 내용·형상·셀 스타일 지도는 DXF·옛 버전의 왕복 보조 자료이고
 *  표(ACAD_TABLE)와 테이블 스타일을 모델 값으로 쓰면 필요 없다(AutoCAD R2018 DWG도 표마다 두지 않는다) */
export const SILENT_OBJECTS: ReadonlySet<string> = new Set(['TABLECONTENT', 'TABLEGEOMETRY', 'CELLSTYLEMAP']);

/** 코드 페이지 이름 → DWG 번호 */
export function codepageNumber(name: string): number {
  const n = name.trim().toUpperCase().replace(/-/g, '_');
  for (let i = 0; i < 64; i++) if (dwgCodepageName(i) === n) return i;
  return 30;
}

const isPaperName = (k: string): boolean => /^\*PAPER_SPACE/.test(k);

/** 코드 페이지 후보(번호): 한·일·중·대만, 키릴, 중유럽, 그리스, 터키, 히브리, 아랍, 발트, 태국, 베트남 */
const CP_CANDIDATES = [40, 38, 39, 41, 29, 28, 32, 33, 34, 35, 36, 37, 44];

/**
 * 문서 문자열을 가장 많이 담을 수 있는 코드 페이지 번호. R2007 전 DWG는 모든 문자열이 한 코드 페이지 바이트이고(AutoCAD는 시스템 코드 페이지 —
 * DWGCODEPAGE 도움말 「Stores the same value as SYSCODEPAGE」), 그 코드 페이지에 없는 글자는 \U+XXXX로 쓴다.
 * 723차: 쓰는 모든 문자열을 본다 — 머리말·표 레코드(설명·확장 자료)·배치·블록 설명·도형(글·재지정·확장 자료)·객체(사전 항목 이름·도면 변수 사전 값·
 * 그룹 설명·원본 태그). 전에는 이름·글·일부 원본 태그만 보아(앞 40만 자까지 — 크기로 자르지 않게 한도도 뺐다), 한글이 도면 변수(DIMLAYER)·그룹·사전 항목 이름·
 * 확장 자료(하이퍼링크)·선종류와 블록 설명·페이지 설정 이름·치수 접미사에만 있으면 \U+XXXX로 써서 다시 열어도 그 글 그대로 보였다(DWG 리더는 표 이름·도면층 설명 등 일부만 푼다)
 * 724차: 머리말은 그 판에 쓰는 변수만 본다 — R2000에 없는 $PROJECTNAME(빠지고 따로 알린다 — io/verloss.ts)에만 한글이 있어도 ANSI_949로 바꾸고 알렸다
 */
function chooseCodepage(doc: CadDocument, cur: number, ver: number): number {
  const chars = new Set<number>();
  const str = (s: string): void => {
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (c >= 0x80) chars.add(c);
    }
  };
  // 수·점(x가 수인 객체)은 부르지 않고 넘긴다(큰 도면에서 저장 시간을 덜 늘리게)
  const deep = (x: object): boolean => typeof (x as { x?: unknown }).x !== 'number';
  // 들른 객체는 다시 보지 않는다(같은 객체를 여러 곳이 가리키거나 서로 가리키는 고리가 있어도 한 번만 — 저장이 끝없이 돌지 않게)
  const seen = new WeakSet<object>();
  const walk = (v: object): void => {
    if (ArrayBuffer.isView(v) || seen.has(v)) return;
    seen.add(v);
    if (v instanceof Map) {
      for (const [k, x] of v) {
        if (typeof k === 'string') str(k);
        if (typeof x === 'string') str(x);
        else if (x && typeof x === 'object' && deep(x)) walk(x);
      }
      return;
    }
    if (Array.isArray(v)) {
      for (let i = 0; i < v.length; i++) {
        const x: unknown = v[i];
        if (typeof x === 'string') str(x);
        else if (x && typeof x === 'object' && deep(x)) walk(x);
      }
      return;
    }
    const o = v as Record<string, unknown>;
    for (const k in o) {
      const x = o[k];
      if (typeof x === 'string') str(x);
      else if (x && typeof x === 'object' && deep(x)) walk(x);
    }
  };
  const written = new Set<string>(HEADER_VARS.filter((v) => v[3] <= ver).map((v) => v[0]));
  for (const [k, x] of doc.header) if (typeof x === 'string' && written.has(k)) str(x);
  for (const m of [doc.layers, doc.linetypes, doc.textStyles, doc.dimStyles, doc.views, doc.ucs, doc.appIds, doc.blockRecords]) walk(m);
  walk(doc.vports);
  walk(doc.layouts);
  for (const b of doc.blocks.values()) {
    walk({ ...b, entities: undefined });
    for (const e of b.entities) {
      try {
        walk(e);
      } catch {
        // 읽다 실패하는 도형은 넘긴다 — 도형 쓰기가 그것만 빼고 알린다(dwg.write_entity_failed)
      }
    }
  }
  walk(doc.objects);
  if (!chars.size) return cur;
  const score = (n: number) => {
    const enc = encoderFor(dwgCodepageName(n));
    let k = 0;
    for (const c of chars) if (enc.canEncode(c)) k++;
    return k;
  };
  let best = cur;
  let bestScore = score(cur);
  if (bestScore === chars.size) return cur;
  for (const n of CP_CANDIDATES) {
    const sc = score(n);
    if (sc > bestScore) {
      best = n;
      bestScore = sc;
    }
  }
  return best;
}

export class WCtx {
  readonly ver: number;
  readonly verStr: string;
  readonly doc: CadDocument;
  readonly warnings: ReadWarning[];
  readonly enc: TextEncoderCp;
  readonly cpNum: number;
  readonly classes: ClassTable;

  /** 쓴 핸들(문서 핸들로 받은 것과 새로 준 것) — 126차부터 비트 표 핸들 모음 */
  private used = new HandleSet();
  /** 문서 핸들로 받은 핸들 중 가장 큰 값(새로 준 핸들은 모두 nextH 아래다) */
  private takenMax = 0;
  private nextH = 1;
  /** 쓸 객체 핸들 */
  readonly live = new HandleSet();
  /** 경고 없이 뺀 빈 객체 */
  readonly silent = new Set<number>();

  // 표
  readonly ctrl = new Map<TableName, number>();
  readonly ltypes: PRec<Linetype>[] = [];
  ltByLayer = 0;
  ltByBlock = 0;
  ltContinuous = 0;
  readonly layers: PRec<Layer>[] = [];
  readonly styles: PRec<TextStyle>[] = [];
  readonly dimstyles: PRec<DimStyle>[] = [];
  readonly appids: PRec<TableRecordBase>[] = [];
  readonly vports: PRec<VPortRecord>[] = [];
  readonly views: PRec<ViewRecord>[] = [];
  readonly ucss: PRec<UcsRecord>[] = [];
  readonly blocks: PBlock[] = [];
  modelBlock!: PBlock;
  paperBlock!: PBlock;
  readonly layouts: PLayout[] = [];
  readonly objects: PObj[] = [];

  // 이름 → 핸들(대문자 키)
  readonly layerH = new Map<string, number>();
  readonly ltypeH = new Map<string, number>();
  readonly styleH = new Map<string, number>();
  readonly dimstyleH = new Map<string, number>();
  readonly appidH = new Map<string, number>();
  readonly blockH = new Map<string, number>();
  readonly ucsH = new Map<string, number>();
  readonly mlstyleH = new Map<string, number>();

  // 사전
  rootDict = 0;
  readonly dicts = new Map<string, number>();
  /** 색상표 이름(대문자) → DBCOLOR 핸들 */
  readonly dbColorH = new Map<string, number>();
  plotStyleNormal = 0;
  /** 모델 값으로 쓰는 표가 있는지 */
  hasTables = false;
  /** 스타일이 없는 표가 쓸 테이블 스타일(Standard) */
  tableStyleStd = 0;

  /** 원본 본문을 되쓸지 */
  readonly useRaw: boolean;
  /** 여러 단 MTEXT를 R2018 전 단 객체로 나눌 때 줄을 재는 문자 엔진(없으면 단선 글꼴) */
  text?: TextEngine;
  /** DXF 원본 태그의 AutoCAD 연관 배열이 있는지(처음 배열 참조 후보를 볼 때 정한다) */
  private acadArrays: boolean | undefined;
  /** 프록시 그림으로 바꿔 쓴 사용자 객체 수 */
  private proxyConverted: number | undefined;
  /** R2004·R2000에 원본 본문(같은 판·고치지 않음) 그대로 쓰는 다중 지시선·표가 있는지 — 있으면 그 판에 없는 스타일도 빼지 않는다(725차). 밑그림이면 그 정의도(726차) */
  private readonly keepOld: Record<string, boolean> = { MLEADERSTYLE: false, TABLESTYLE: false, PDFDEFINITION: false, DWFDEFINITION: false, DGNDEFINITION: false };
  /** 나눠 쓴 다중 지시선(726차: 다른 종류로 바꾸거나 뺀 메시·밑그림·치수도)의 확장 사전(대문자 핸들) — 그것과 그 아래(주석 축척 레코드 등)는 쓰지 않는다(DXF 쓰기와 같다) */
  private readonly lostXdicts = new Set<string>();
  /** 다중 지시선을 나눌 때 푸는 문자 스타일·블록 이름 */
  private mlNames: MLeaderNames | undefined;
  /** 계획하는 문서 객체(planEntity가 PEnt.src로 단다)와 R2018 첫 단에 합친 다른 단(빠진 것이 아니다) */
  private planning: Entity | undefined;
  private readonly folded = new Set<Entity>();

  constructor(doc: CadDocument, ver: number, warnings: ReadWarning[], useRaw = true) {
    this.useRaw = useRaw;
    this.doc = doc;
    this.ver = ver;
    this.verStr = `AC${ver}`;
    this.warnings = warnings;
    const cp = typeof doc.header.get('$DWGCODEPAGE') === 'string' ? (doc.header.get('$DWGCODEPAGE') as string) : doc.codepage;
    let cpNum = codepageNumber(cp || 'ANSI_1252');
    // R2007 이전은 문자열이 코드 페이지 바이트다: 도면 코드 페이지로 못 쓰는 글자가 있으면 더 맞는 코드 페이지를 고른다
    if (ver < R2007) {
      const better = chooseCodepage(doc, cpNum, ver);
      if (better !== cpNum) {
        warnOnce(warnings, 'dwg.write_codepage', `도면 코드 페이지(${dwgCodepageName(cpNum)})로 쓸 수 없는 글자가 있어 ${dwgCodepageName(better)}로 썼습니다.`);
        cpNum = better;
      }
    }
    this.cpNum = cpNum;
    this.enc = encoderFor(dwgCodepageName(this.cpNum));
    this.classes = new ClassTable(doc.classes);
  }

  warn(code: string, message: string, detail?: Record<string, unknown>): void {
    warnOnce(this.warnings, code, message, detail);
  }

  // -------------------------------------------------------------------------
  // 핸들
  // -------------------------------------------------------------------------

  /** 문서 핸들을 쓰거나(처음 보는 값) 새로 준다 */
  take(s: string | undefined): number {
    const h = parseHandle(s);
    if (h > 0 && !this.used.has(h)) {
      this.used.add(h);
      if (h > this.takenMax) this.takenMax = h;
      return h;
    }
    return this.alloc();
  }

  alloc(): number {
    while (this.used.has(this.nextH)) this.nextH++;
    const h = this.nextH++;
    this.used.add(h);
    return h;
  }

  /** 쓴 핸들 중 가장 큰 값 + 1(새로 준 핸들은 nextH 아래라 문서 핸들로 받은 것만 견준다) */
  get handseed(): number {
    return Math.max(this.nextH, this.takenMax + 1);
  }

  /** 다른 객체를 가리키는 핸들(쓰지 않는 객체면 0) */
  ref(s: string | undefined): number {
    const h = parseHandle(s);
    return h && this.live.has(h) ? h : 0;
  }

  refs(list: string[] | undefined): number[] {
    if (!list) return [];
    const out: number[] = [];
    for (const s of list) {
      const h = this.ref(s);
      if (h) out.push(h);
    }
    return out;
  }

  /** 객체 핸들 → 그것을 담은 쓸 GROUP 핸들(처음 물을 때 쓸 객체 목록에서 구한다) */
  private groupOf: Map<number, number[]> | undefined;

  /**
   * 그룹 구성원 도형의 반응자: 제 반응자 + 그것을 담은 쓸 GROUP(이미 있으면 더하지 않음). 구성원이 아니면 undefined(제 반응자 그대로).
   * AutoCAD는 그룹을 구성원 객체의 영구 반응자로 둔다 — DXF 쓰기(`dxf/wcontext.ts` 그룹 반응자)와 같은 셈(`io/groupreactors.ts`, 620차 —
   * 전에는 DWG에서 빠졌다). 맨 위 도형에만 쓴다(정점·SEQEND는 부모에서 반응자를 뺀 사본).
   */
  groupReactors(e: { handle: string; reactors?: string[] }): string[] | undefined {
    this.groupOf ??= groupReactorMap(this.objects.filter((po) => po.o.type === 'GROUP').map((po) => [po.h, this.refs((po.o as GroupObject).entities)] as const));
    const groups = this.groupOf.get(this.ref(e.handle));
    if (!groups) return undefined;
    const have = new Set(this.refs(e.reactors));
    const add = [...new Set(groups)].filter((g) => !have.has(g));
    return add.length ? [...(e.reactors ?? []), ...add.map(hexOf)] : undefined;
  }

  /** 원본 본문을 그대로 쓸 수 있는지(같은 버전, 같은 지문, 같은 핸들) */
  /** 원본 본문을 이 버전으로 되쓸 수 있는지(핸들 확인은 rawFor) */
  rawUsable(x: { dwgRaw?: DwgRawBody }): boolean {
    const r = x.dwgRaw;
    return !!r && this.useRaw && r.version === this.verStr && r.fingerprint === fingerprint(x);
  }

  rawFor(x: { dwgRaw?: DwgRawBody; handle: string }, h: number): DwgRawBody | undefined {
    const r = x.dwgRaw;
    if (!r || !this.useRaw || r.version !== this.verStr || parseHandle(x.handle) !== h) return undefined;
    if (r.fingerprint !== fingerprint(x)) return undefined;
    return r;
  }

  // -------------------------------------------------------------------------
  // 이름 풀기
  // -------------------------------------------------------------------------

  layer(name: string | undefined): number {
    return this.layerH.get(tableKey(name || '0')) ?? this.layerH.get('0') ?? 0;
  }

  /** 도형 선종류: [플래그, 핸들] */
  linetype(name: string | undefined): [number, number] {
    const r = this.linetypeOf(name);
    if (r) return r;
    this.warn('dwg.write_missing_linetype', '없는 선종류를 ByLayer로 썼습니다.');
    return [0, 0];
  }

  /** linetype과 같되 없는 선종류면 경고 없이 undefined */
  linetypeOf(name: string | undefined): [number, number] | undefined {
    const k = tableKey(name || 'ByLayer');
    if (k === 'BYLAYER') return [0, 0];
    if (k === 'BYBLOCK') return [1, 0];
    if (k === 'CONTINUOUS') return [2, 0];
    const h = this.ltypeH.get(k);
    return h ? [3, h] : undefined;
  }

  ltypeHandle(name: string | undefined): number {
    if (!name) return 0;
    return this.ltypeH.get(tableKey(name)) ?? 0;
  }

  style(name: string | undefined): number {
    return this.styleH.get(tableKey(name || 'Standard')) ?? this.styleH.get('STANDARD') ?? 0;
  }

  dimstyle(name: string | undefined): number {
    return this.dimstyleH.get(tableKey(name || 'Standard')) ?? this.dimstyleH.get('STANDARD') ?? this.dimstyles[0]?.h ?? 0;
  }

  block(name: string | undefined): number {
    if (!name) return 0;
    return this.blockH.get(tableKey(name)) ?? 0;
  }

  /** 화살촉 블록 이름(앞의 밑줄이 빠졌을 수 있다) */
  arrowBlock(name: string | number | undefined): number {
    if (typeof name !== 'string' || !name) return 0;
    return this.blockH.get(tableKey(name)) ?? this.blockH.get(tableKey('_' + name)) ?? 0;
  }

  appid(name: string): number {
    return this.appidH.get(tableKey(name)) ?? 0;
  }

  // -------------------------------------------------------------------------
  // 계획
  // -------------------------------------------------------------------------

  plan(): void {
    const doc = this.doc;
    // 1. 문서의 핸들 중 가장 큰 값 뒤에서 새 핸들을 준다
    let max = 0;
    const see = (s: string | undefined) => {
      const h = parseHandle(s);
      if (h > max) max = h;
    };
    for (const m of [doc.layers, doc.linetypes, doc.textStyles, doc.dimStyles, doc.views, doc.ucs, doc.appIds, doc.blockRecords]) for (const r of m.values()) see(r.handle);
    for (const v of doc.vports) see(v.handle);
    for (const b of doc.blocks.values()) {
      see(b.handle);
      see(b.recordHandle);
      see(b.endHandle);
      for (const e of b.entities) {
        see(e.handle);
        if (e.type === 'INSERT') for (const a of e.attribs) see(a.handle);
      }
    }
    for (const [k, o] of doc.objects) {
      see(k);
      see(o.handle);
    }
    for (const l of doc.layouts) see(l.handle);
    if (doc.tableHeads) for (const t of doc.tableHeads.values()) see(t.handle);
    see(doc.rootDictionary);
    this.nextH = max + 1;

    // 2. 표 제어 객체(DXF 표 머리 핸들을 이어 쓴다)
    const heads = doc.tableHeads;
    for (const t of ['BLOCK_RECORD', 'LAYER', 'STYLE', 'LTYPE', 'VIEW', 'UCS', 'VPORT', 'APPID', 'DIMSTYLE'] as TableName[]) {
      this.ctrl.set(t, this.take(heads?.get(t)?.handle));
    }
    if (this.ver <= 1015) this.ctrl.set('VPENT', this.alloc());

    // 3. 표 레코드
    this.planTables();
    // 4. 블록과 도형
    this.planBlocks();
    // 5. 비도형 객체
    this.planObjects();
    // 6. 확장 자료의 앱 이름(없으면 APPID를 만든다)
    this.planAppIds();

    for (const h of this.ctrl.values()) this.live.add(h);
  }

  private planTables(): void {
    const doc = this.doc;
    // 선종류: ByBlock·ByLayer는 따로(제어 객체의 끝 핸들)
    for (const lt of doc.linetypes.values()) {
      const k = tableKey(lt.name);
      if (k === 'BYLAYER' && !this.ltByLayer) {
        this.ltByLayer = this.take(lt.handle);
        this.ltypeH.set(k, this.ltByLayer);
        continue;
      }
      if (k === 'BYBLOCK' && !this.ltByBlock) {
        this.ltByBlock = this.take(lt.handle);
        this.ltypeH.set(k, this.ltByBlock);
        continue;
      }
      if (!k || this.ltypeH.has(k)) continue;
      const h = this.take(lt.handle);
      this.ltypes.push({ rec: lt, h });
      this.ltypeH.set(k, h);
    }
    if (!this.ltByLayer) this.ltypeH.set('BYLAYER', (this.ltByLayer = this.alloc()));
    if (!this.ltByBlock) this.ltypeH.set('BYBLOCK', (this.ltByBlock = this.alloc()));
    if (!this.ltypeH.has('CONTINUOUS')) {
      const rec: Linetype = { name: 'Continuous', handle: '', flags: 0, description: 'Solid line', patternLength: 0, elements: [] };
      const h = this.alloc();
      this.ltypes.unshift({ rec, h });
      this.ltypeH.set('CONTINUOUS', h);
    }
    this.ltContinuous = this.ltypeH.get('CONTINUOUS')!;

    const recs = <T extends TableRecordBase>(src: Iterable<T>, out: PRec<T>[], names: Map<string, number> | null, key: (r: T) => string = (r) => tableKey(r.name)): void => {
      for (const rec of src) {
        const k = key(rec);
        if (names) {
          if (names.has(k)) continue;
        }
        const h = this.take(rec.handle);
        out.push({ rec, h });
        if (names) names.set(k, h);
      }
    };
    recs(this.doc.layers.values(), this.layers, this.layerH);
    if (!this.layerH.has('0')) {
      const rec: Layer = { name: '0', handle: '', flags: 0, color: { aci: 7 }, off: false, frozen: false, locked: false, linetype: 'Continuous', lineweight: -3, plot: true, transparency: 255 };
      const h = this.alloc();
      this.layers.unshift({ rec, h });
      this.layerH.set('0', h);
    }
    // 도형이 가리키는데 표에 없는 도면층은 만든다(DXF를 읽는 AutoCAD처럼)
    {
      const missing = new Set<string>();
      const see = (n: string | undefined) => {
        if (n && !this.layerH.has(tableKey(n))) missing.add(n);
      };
      for (const b of doc.blocks.values()) {
        see(b.layer);
        for (const e of b.entities) {
          see(e.layer);
          if (e.type === 'INSERT') for (const a of e.attribs) see(a.layer);
        }
      }
      for (const name of missing) {
        if (this.layerH.has(tableKey(name))) continue;
        const rec: Layer = { name, handle: '', flags: 0, color: { aci: 7 }, off: false, frozen: false, locked: false, linetype: 'Continuous', lineweight: -3, plot: true, transparency: 255 };
        const h = this.alloc();
        this.layers.push({ rec, h });
        this.layerH.set(tableKey(name), h);
      }
    }
    // 문자 스타일: 이름 없는 쉐이프 파일 항목은 이름 표에 넣지 않는다
    for (const s of doc.textStyles.values()) {
      const k = tableKey(s.name);
      if (k && this.styleH.has(k)) continue;
      const h = this.take(s.handle);
      this.styles.push({ rec: s, h });
      if (k) this.styleH.set(k, h);
    }
    if (!this.styleH.has('STANDARD')) {
      const rec: TextStyle = { name: 'Standard', handle: '', flags: 0, height: 0, widthFactor: 1, oblique: 0, generation: 0, lastHeight: 2.5, font: 'txt', bigFont: '' };
      const h = this.alloc();
      this.styles.unshift({ rec, h });
      this.styleH.set('STANDARD', h);
    }
    recs(doc.dimStyles.values(), this.dimstyles, this.dimstyleH);
    if (!this.dimstyles.length) {
      const rec: DimStyle = { name: 'Standard', handle: '', flags: 0, vars: { ...DIM_VAR_DEFAULTS } };
      const h = this.alloc();
      this.dimstyles.unshift({ rec, h });
      this.dimstyleH.set('STANDARD', h);
    }
    recs(doc.appIds.values(), this.appids, this.appidH);
    if (!this.appidH.has('ACAD')) {
      const h = this.alloc();
      this.appids.unshift({ rec: { name: 'ACAD', handle: '', flags: 0 }, h });
      this.appidH.set('ACAD', h);
    }
    const vpNames = new Set<string>();
    for (const v of doc.vports) {
      const h = this.take(v.handle);
      this.vports.push({ rec: v, h });
      vpNames.add(tableKey(v.name));
    }
    if (!vpNames.has('*ACTIVE')) {
      const rec: VPortRecord = {
        name: '*Active',
        handle: '',
        flags: 0,
        lowerLeft: { x: 0, y: 0 },
        upperRight: { x: 1, y: 1 },
        center: { x: 0, y: 0 },
        snapBase: { x: 0, y: 0 },
        snapSpacing: { x: 0.5, y: 0.5 },
        gridSpacing: { x: 0.5, y: 0.5 },
        viewDirection: { x: 0, y: 0, z: 1 },
        viewTarget: { x: 0, y: 0, z: 0 },
        height: 9,
        aspect: 1.5,
        lensLength: 50,
        twist: 0,
      };
      this.vports.unshift({ rec, h: this.alloc() });
    }
    recs(doc.views.values(), this.views, null);
    recs(doc.ucs.values(), this.ucss, this.ucsH);
    for (const list of [this.ltypes, this.layers, this.styles, this.dimstyles, this.appids, this.vports, this.views, this.ucss] as PRec<TableRecordBase>[][]) for (const r of list) this.live.add(r.h);
    this.live.add(this.ltByLayer);
    this.live.add(this.ltByBlock);
  }

  private planBlocks(): void {
    const doc = this.doc;
    const seen = new Set<string>();
    const list: { key: string; def: BlockDef }[] = [];
    for (const [key, def] of doc.blocks) {
      const k = tableKey(def.name || key);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      list.push({ key: k, def });
    }
    // 없는 블록을 가리키는 블록 참조·치수·표: 빈 블록 정의를 만든다(DXF 쓰기와 같다 — 비어 있는 블록 핸들은 AutoCAD가 읽지 못한다)
    const missing: string[] = [];
    for (const def of doc.blocks.values()) {
      for (const e of def.entities) {
        const ref = e.type === 'INSERT' || e.type === 'DIMENSION' || e.type === 'ACAD_TABLE' ? e.block : '';
        const k = ref ? tableKey(ref) : '';
        if (!k || seen.has(k)) continue;
        seen.add(k);
        missing.push(ref);
        list.push({ key: k, def: { name: ref, handle: '', recordHandle: '', basePoint: { x: 0, y: 0, z: 0 }, flags: ref.startsWith('*') ? 1 : 0, entities: [] } });
      }
    }
    if (missing.length) this.warn('block.missing', '없는 블록을 가리키는 객체가 있어 빈 블록 정의를 만들었습니다.', { items: missing.slice(0, 20), count: missing.length });
    // 치수 변수가 가리키는 기본 화살촉(714차 — 전에는 핸들 0으로 써 다시 열면 닫고 채운 화살촉)
    for (const def of missingArrowBlocks(doc)) {
      const k = tableKey(def.name);
      if (seen.has(k)) continue;
      seen.add(k);
      list.push({ key: k, def });
    }
    if (!seen.has(MODEL_SPACE)) list.push({ key: MODEL_SPACE, def: { name: '*Model_Space', handle: '', recordHandle: '', basePoint: { x: 0, y: 0, z: 0 }, flags: 0, entities: [] } });
    if (!seen.has(PAPER_SPACE)) list.push({ key: PAPER_SPACE, def: { name: '*Paper_Space', handle: '', recordHandle: '', basePoint: { x: 0, y: 0, z: 0 }, flags: 0, entities: [] } });
    for (const { key, def } of list) {
      const rec = doc.blockRecords.get(key) ?? { name: def.name, handle: def.recordHandle, flags: 0, insertUnits: 0, explodable: true, scalable: true };
      const recH = this.take(def.recordHandle || rec.handle);
      const pb: PBlock = {
        key,
        name: key === MODEL_SPACE ? '*Model_Space' : key === PAPER_SPACE ? '*Paper_Space' : def.name,
        def,
        rec,
        recH,
        beginH: this.take(def.handle),
        endH: this.take(def.endHandle),
        mode: key === MODEL_SPACE ? 2 : key === PAPER_SPACE ? 1 : 0,
        layoutH: 0,
        ents: [],
      };
      this.blocks.push(pb);
      this.blockH.set(key, recH);
      this.live.add(recH);
      this.live.add(pb.beginH);
      this.live.add(pb.endH);
      if (key === MODEL_SPACE) this.modelBlock = pb;
      if (key === PAPER_SPACE) this.paperBlock = pb;
    }
    // 도형
    let dropped: Record<string, number> = {};
    const acisWires: Record<string, number> = {};
    for (const pb of this.blocks) {
      // 외부 참조·덧씌우기 블록 레코드는 도형을 소유하지 않는다(내용은 참조 파일에 있다)
      if (pb.def.flags & 12 && pb !== this.modelBlock && pb !== this.paperBlock) continue;
      // 여러 단 MTEXT: R2018은 단 묶음을 첫 단 자리의 한 객체로(다른 단은 쓰지 않는다), 그 전은 한 객체를 단 객체로(io/mtextcols.ts)
      const cols = this.ver >= R2018 ? columnsForR2018(pb.def.entities) : null;
      for (const e0 of pb.def.entities) {
        let e = e0;
        this.planning = e0;
        if (cols?.has(e0)) {
          const merged = cols.get(e0);
          if (!merged) {
            // 첫 단에 합친 다른 단(개수만큼 센다 — 저장 뒤 참고)
            this.warn('mtext.columns_merged', COLUMNS_MERGED);
            this.folded.add(e0);
            continue;
          }
          e = merged;
        }
        if (this.ver < R2018 && e.type === 'MTEXT' && e.columns && e.columns.type > 0) {
          const s = splitColumnsForLegacy(e, this.doc.textStyles.get(tableKey(e.style)), this.text);
          if (!s) this.warn('mtext.columns_dropped', COLUMNS_DROPPED);
          else {
            const head = this.planEntity(s.head, dropped);
            const rest = s.members.map((m) => this.planEntity(m, dropped)).filter((x): x is PEnt => !!x);
            if (head) {
              if (rest.length) head.e = linkColumnHead(s, rest.map((x) => x.h.toString(16).toUpperCase()));
              pb.ents.push(head, ...rest);
            }
            continue;
          }
        }
        // 725차: R2004·R2000에는 다중 지시선을 DXF 쓰기처럼 3D 폴리선·선·여러 줄 문자·블록 참조로 나눈다. 이 앱은 프록시 그림을 쓰지 않아
        // 그대로 쓰면 옛 AutoCAD(2004~2007)·다른 프로그램에서 보이지 않는다(AutoCAD는 그림과 함께 그대로 쓴다). 같은 판 원본 본문(그 그림 포함)이 그대로면 그대로 쓴다
        if (e.type === 'MULTILEADER' && this.ver < R2007 && !this.rawFor(e, parseHandle(e.handle))) {
          this.warn('entity.mleader_exploded', '이 버전에 없는 MULTILEADER를 선·문자·블록으로 분해했습니다.');
          if (e.xdict) this.lostXdicts.add(e.xdict.toUpperCase());
          const parts = explodeMLeaderWith(e, (this.mlNames ??= mleaderNames(this.doc)));
          for (const x of parts) {
            const pe = this.planEntity(x, dropped);
            if (pe) pb.ents.push(pe);
          }
          continue;
        }
        // 726차: 나선·메시·밑그림·호 길이/꺾기 반지름 치수도 그 판에 없으면 DXF 쓰기처럼 그 판에 있는 꼴로(빼거나)
        const older = this.olderForm(e);
        if (older) {
          for (const x of older) {
            const pe = this.planEntity(x, dropped);
            if (pe) pb.ents.push(pe);
          }
          continue;
        }
        // 원본 본문으로 쓸 수 없는 사용자 객체: 프록시 그림이 있으면 보이는 모양을 보통 도형으로 남긴다(DXF 쓰기와 같다)
        if (e.type === 'UNKNOWN' && e.graphics?.length && !(this.useRaw && e.dwgRaw?.version === this.verStr)) {
          const dec = decoderFor(codepageToEncoding(this.doc.codepage || 'ANSI_1252'));
          const geo = proxyEntities(e, (b) => dec.decode(b));
          if (geo.length) {
            this.proxyConverted = (this.proxyConverted ?? 0) + 1;
            geo.forEach((x, i) => {
              const pe = this.planEntity({ ...x, handle: i === 0 ? e.handle : '', owner: e.owner } as Entity, dropped);
              if (pe) pb.ents.push(pe);
            });
            continue;
          }
        }
        // ACIS 객체를 이 버전으로 쓸 수 없으면(원본 본문은 다른 버전, R2000 SAT도 없음) 모서리 선을 3D 폴리선으로 남긴다
        if (ACIS_ENTITIES.has(e.type) && !this.rawUsable(e) && !(this.ver === R2000 && satForR2000(e))) {
          const polys = acisWirePolylines(e);
          if (polys.length) {
            acisWires[e.type] = (acisWires[e.type] ?? 0) + 1;
            for (const x of polys) {
              const pe = this.planEntity(x, dropped);
              if (pe) pb.ents.push(pe);
            }
            continue;
          }
        }
        const pe = this.planEntity(e, dropped);
        if (pe) pb.ents.push(pe);
      }
    }
    this.planning = undefined;
    if (Object.keys(acisWires).length) this.warn('entity.acis_as_wires', 'ACIS 자료를 이 버전으로 쓸 수 없어 ACIS 객체를 와이어(3D 폴리선)로 썼습니다.', { types: acisWires });
    // 표는 가리키는 그림 블록이 있어야 한다 — 이름이 없으면 planEntity가 뺐고(730차 unwritable), 없는 이름은 위에서 빈 블록 정의를 만들었다
    if (this.proxyConverted) this.warn('entity.proxy_as_geometry', `내용을 알 수 없는 사용자 객체 ${this.proxyConverted}개를 그 그림(선·호·문자)으로 바꿔 썼습니다.`);
    const n = Object.values(dropped).reduce((a, b) => a + b, 0);
    if (n) this.warn('dwg.write_entity_dropped', `이 버전으로 쓸 수 없는 도형 ${n}개를 뺐습니다(원본 자료가 없거나 다른 버전).`, { types: dropped });
    dropped = {};

    // 배치
    this.planLayouts();
  }

  private planEntity(e: Entity, dropped: Record<string, number>): PEnt | null {
    const h = this.take(e.handle);
    const pe: PEnt = { e, h, src: this.planning };
    // DXF의 AutoCAD 연관 배열: 연관 객체는 DWG로 못 쓰므로 이 앱의 배열 기록을 붙여 쓴다(assocarray.ts)
    if (e.type === 'INSERT' && e.reactors?.length && (this.acadArrays ??= hasAcadArrays(this.doc))) {
      const xdata = arrayRecordXData(this.doc, e);
      if (xdata) pe.e = { ...e, xdata };
    }
    const raw = this.rawFor(e, h);
    const sat = !raw && this.ver === R2000 ? satForR2000(e) : null;
    // 730차: 모양이 잘못된 객체·이름도 번호도 모르는 쉐이프·정의 없는 이미지·밑그림·그림 블록 이름이 없는 표는 DXF 쓰기와 같은 판단·같은 알림으로 뺀다(io/mlexplode.ts unwritable).
    // 전에는 그대로 써(정의 핸들 0·쉐이프 번호 0, 차수 0 스플라인은 이 앱도 다시 읽지 못함) DXF로 저장할 때만 빠졌고, R2000의 블록 없는 표는 「삽입으로 썼습니다」와 「뺐습니다」를 함께 보였다
    const no = raw || sat ? null : unwritable(e, this.ver, (s, types) => !!s && types.includes(this.doc.objects.get(s.toUpperCase())?.type ?? ''));
    if (no) {
      if (no.type) this.warnType(no.code, no.message, no.type);
      else this.warn(no.code, no.message);
      return null;
    }
    // 731차: 이름만 있는 쉐이프는 불러온 쉐이프 파일에서 찾은 번호·그 쉐이프 파일 스타일로 쓰고, 못 찾으면 묻고 뺀다.
    // 전에는 세 판 모두 번호 0으로 써(이름도 잃음) 다시 열면 아무 쉐이프도 아니었고 저장 전 확인에 줄이 없었다
    if (!raw && e.type === 'SHAPE' && e.name && !(e.shapeNumber! > 0)) {
      const at = shapeByName(this.doc, this.text?.shx, e);
      if (!at) {
        this.warn('entity.shape_dropped', SHAPE_NUMBER_UNKNOWN);
        return null;
      }
      const st = this.styles.find((s) => s.rec === at.style)?.h;
      pe.e = { ...e, shapeNumber: at.num, styleHandle: st ? st.toString(16).toUpperCase() : e.styleHandle };
    }
    if (raw) {
      pe.raw = raw;
      if (e.type === 'MULTILEADER' && this.ver < R2007) this.keepOld.MLEADERSTYLE = true;
      if (e.type === 'ACAD_TABLE' && this.ver < R2004) this.keepOld.TABLESTYLE = true;
      if (e.type.endsWith('UNDERLAY')) this.keepOld[e.type.replace('UNDERLAY', 'DEFINITION')] = true;
    } else if (sat) pe.acisSat = sat;
    else if (RAW_ONLY_ENTITIES.has(e.type) && !(e.type === 'OLE2FRAME' && e.ole)) {
      const t = e.type === 'UNKNOWN' ? e.originalType : e.type;
      dropped[t] = (dropped[t] ?? 0) + 1;
      return null;
    } else if (e.type === 'ACAD_TABLE') {
      if (this.ver < R2004) {
        // 725차: R2000에는 DXF 쓰기처럼 표 그림 블록의 블록 참조로 쓴다(표는 R2004부터 — 프록시 그림 없이 그대로 쓰면 옛 프로그램에서 보이지 않는다)
        pe.asInsert = true;
        this.warn('entity.table_as_insert', '이 버전에 없는 표(ACAD_TABLE)를 표 그림 블록의 삽입으로 썼습니다.');
      } else if (e.rows > 0 && e.columns > 0 && e.rows * e.columns <= 100000) {
        pe.table = true;
        this.hasTables = true;
      } else {
        pe.asInsert = true;
        this.warn('dwg.write_table_as_insert', '행·열이 없는 표(ACAD_TABLE)를 그림 블록의 블록 참조로 썼습니다.');
      }
    } else if (e.type === 'MPOLYGON') {
      pe.asHatch = true;
      this.warn('dwg.write_mpolygon', 'MPOLYGON을 HATCH로 썼습니다.');
    }
    if (!pe.raw && e.type === 'INSERT' && e.attribs.length) {
      pe.subs = e.attribs.map((a) => this.take(a.handle));
      pe.seqend = this.alloc();
    } else if (!pe.raw && e.type === 'POLYLINE') {
      pe.subs = [];
      for (let i = 0, n = polyCount(e); i < n; i++) pe.subs.push(this.alloc());
      pe.seqend = this.alloc();
    } else if (pe.raw && e.type === 'INSERT') {
      // 원본 본문으로 쓰는 INSERT는 없다(속성이 있으면 모델로 쓴다)
    }
    this.live.add(h);
    if (pe.subs) for (const s of pe.subs) this.live.add(s);
    if (pe.seqend) this.live.add(pe.seqend);
    return pe;
  }

  /**
   * 통째로 쓰지 않은 문서 객체(729차 — 계획(plan)과 도형 쓰기(EntityWriter.writeBlock) 뒤에 부른다): 그 판에 없거나 쓸 수 없어 뺀 것과 쓰다 실패한 것.
   * 저장 전 확인의 값 셈(io/verloss.ts versionLosses)이 이것으로 가른다 — 전에는 쓰기 전에 세어 그림 없는 ACIS·모르는 객체·그림 블록 없는 표의 투명도를
   * 「객체는 남습니다」에 한 번 더 셌다(DXF 쓰기의 gone과 같다 — 728차)
   */
  gone(): Set<Entity> {
    const kept = new Set<Entity>(this.folded);
    for (const pb of this.blocks) for (const pe of pb.ents) if (pe.src) kept.add(pe.src);
    const out = new Set<Entity>();
    for (const pb of this.blocks) {
      if (pb.def.flags & 12 && pb !== this.modelBlock && pb !== this.paperBlock) continue;
      for (const e of pb.def.entities) if (!kept.has(e)) out.add(e);
    }
    return out;
  }

  private planLayouts(): void {
    const doc = this.doc;
    const layoutObjs = new Map<string, LayoutObject>();
    for (const o of doc.objects.values()) if (o.type === 'LAYOUT') layoutObjs.set(o.handle, o as LayoutObject);
    const usedBlocks = new Set<string>();
    for (const lay of doc.layouts) {
      const bk = tableKey(lay.blockName);
      const pb = this.blocks.find((b) => b.key === bk);
      if (!pb) {
        this.warn('dwg.write_layout_dropped', '블록이 없는 배치를 뺐습니다.');
        continue;
      }
      if (usedBlocks.has(bk)) continue;
      usedBlocks.add(bk);
      const h = this.take(lay.handle);
      this.layouts.push({ lay, h, obj: layoutObjs.get(lay.handle) });
      pb.layoutH = h;
      this.live.add(h);
    }
    // 배치가 없는 모형·종이 공간 블록
    let n = this.layouts.length;
    for (const pb of this.blocks) {
      if (pb.layoutH || (pb.key !== MODEL_SPACE && !isPaperName(pb.key))) continue;
      const lay = pb.key === MODEL_SPACE ? defaultLayout('Model', '*Model_Space', 0) : defaultLayout(this.uniqueLayoutName(), pb.name, n);
      const h = this.alloc();
      this.layouts.push({ lay, h });
      pb.layoutH = h;
      this.live.add(h);
      n++;
    }
  }

  private uniqueLayoutName(): string {
    const names = new Set(this.layouts.map((l) => l.lay.name.toUpperCase()));
    for (let i = 1; ; i++) if (!names.has(`LAYOUT${i}`)) return `Layout${i}`;
  }

  private planObjects(): void {
    const doc = this.doc;
    const dropped: Record<string, number> = {};
    let oldDropped = false;
    const layoutHandles = new Set(this.layouts.map((l) => l.lay.handle).filter(Boolean));
    for (const [key, o] of doc.objects) {
      if (o.type === 'LAYOUT') continue; // 배치는 따로
      if (layoutHandles.has(key)) continue;
      const h = this.take(o.handle || key);
      const po: PObj = { o: dbColorFromRaw(o), h };
      // 725차: 나눠 쓴 다중 지시선의 확장 사전과 그 아래, 그 판에 없는 다중 지시선·테이블 스타일(DXF 쓰기처럼 — Standard 아닌 것은 io/verloss.ts가 센다).
      // 726차: 뺀 밑그림의 정의도(io/verloss.ts가 센다)
      if (this.underLostXdict(o) || this.oldKindDropped(o)) {
        this.silent.add(h);
        oldDropped = true;
        continue;
      }
      const raw = this.rawFor(o, h);
      if (raw) po.raw = raw;
      else if (SILENT_OBJECTS.has(o.type)) {
        this.silent.add(h);
        continue;
      } else if (!NATIVE_OBJECTS.has(o.type) || !this.nativeObjectOk(po.o)) {
        // 자료가 하나도 없는 객체(새 도면의 기본 TABLESTYLE 등)는 잃을 것이 없어 조용히 뺀다
        const g = o as GenericObject;
        if (!o.dwgRaw && !g.raw?.length && !g.xdata?.length && !g.color) {
          this.silent.add(h);
          continue;
        }
        dropped[o.type] = (dropped[o.type] ?? 0) + 1;
        continue;
      }
      this.objects.push(po);
      this.live.add(h);
    }
    // 동적 블록 평가 그래프는 노드를 하나라도 쓰지 못하면(다른 버전으로 쓸 수 없는 노드) 그래프와 그 노드를 모두 뺀다.
    // 빈 핸들을 가리키는 그래프보다 정의가 없는 보통 블록이 낫다(ACAD_ENHANCEDBLOCK 사전 항목도 빠진다).
    const deadGraphs = new Set<number>();
    for (const po of this.objects) {
      if (po.o.type !== 'ACAD_EVALUATION_GRAPH') continue;
      const nodes = ((po.o as GenericObject).raw ?? []).filter((t) => t.code === 360).map((t) => parseHandle(String(t.value)));
      if (!nodes.every((n) => n && this.live.has(n))) deadGraphs.add(po.h);
    }
    if (deadGraphs.size) {
      const keep = this.objects.filter((po) => {
        if (!deadGraphs.has(po.h) && !deadGraphs.has(parseHandle(po.o.owner))) return true;
        this.live.delete(po.h);
        dropped[po.o.type] = (dropped[po.o.type] ?? 0) + 1;
        return false;
      });
      this.objects.length = 0;
      pushAll(this.objects, keep);
    }
    for (const po of this.objects) {
      const c = po.o.type === 'DBCOLOR' ? (po.o as GenericObject).color : undefined;
      if (c?.name && !this.dbColorH.has(c.name.toUpperCase())) this.dbColorH.set(c.name.toUpperCase(), po.h);
    }
    // 뺀 객체를 가리키는 원본 본문 사전(같은 판에서 읽은 ACAD_MLEADERSTYLE 등)은 항목을 걸러 모델 값으로 쓴다
    if (oldDropped)
      for (const po of this.objects)
        if (po.raw && (po.o.type === 'DICTIONARY' || po.o.type === 'ACDBDICTIONARYWDFLT') && [...(po.o as DictionaryObject).entries.values()].some((x) => this.silent.has(parseHandle(x)))) delete po.raw;
    const n = Object.values(dropped).reduce((a, b) => a + b, 0);
    if (n) this.warn('dwg.write_object_dropped', `이 버전으로 쓸 수 없는 객체 ${n}개를 뺐습니다(원본 자료가 없거나 다른 버전).`, { types: dropped });

    // 루트 사전
    const byH = new Map<number, PObj>();
    for (const po of this.objects) byH.set(po.h, po);
    const isDict = (po: PObj | undefined) => !!po && (po.o.type === 'DICTIONARY' || po.o.type === 'ACDBDICTIONARYWDFLT');
    let root = parseHandle(doc.rootDictionary);
    if (!isDict(byH.get(root))) root = 0;
    let rootObj: DictionaryObject;
    if (root) rootObj = byH.get(root)!.o as DictionaryObject;
    else {
      root = this.alloc();
      rootObj = { type: 'DICTIONARY', handle: root.toString(16).toUpperCase(), entries: new Map(), hardOwner: false, cloning: 1 };
      const po = { o: rootObj, h: root };
      this.objects.unshift(po);
      byH.set(root, po);
      this.live.add(root);
    }
    this.rootDict = root;
    // 루트 사전 항목을 고쳐 쓸 수 있게 복제
    const rootCopy: DictionaryObject = { ...rootObj, entries: new Map(rootObj.entries) };
    byH.get(root)!.o = rootCopy;

    const sub = (name: string, make: (h: number) => CadObject, wdflt = false): number => {
      const cur = parseHandle(rootCopy.entries.get(name));
      const po = byH.get(cur);
      if (cur && isDict(po) && (!wdflt || po!.o.type === 'ACDBDICTIONARYWDFLT' || po!.o.type === 'DICTIONARY')) {
        this.dicts.set(name, cur);
        return cur;
      }
      const h = this.alloc();
      const o = make(h);
      const npo = { o, h };
      this.objects.push(npo);
      byH.set(h, npo);
      this.live.add(h);
      rootCopy.entries.set(name, hexOf(h));
      this.dicts.set(name, h);
      return h;
    };
    const emptyDict = (h: number): DictionaryObject => ({ type: 'DICTIONARY', handle: hexOf(h), owner: hexOf(root), reactors: [hexOf(root)], entries: new Map(), hardOwner: false, cloning: 1 });
    sub('ACAD_GROUP', emptyDict);
    sub('ACAD_LAYOUT', emptyDict);
    sub('ACAD_PLOTSETTINGS', emptyDict);
    sub('ACAD_MLINESTYLE', emptyDict);
    sub('ACAD_PLOTSTYLENAME', (h) => ({ ...emptyDict(h), type: 'ACDBDICTIONARYWDFLT' }), true);
    if (this.ver >= R2004) {
      sub('ACAD_MATERIAL', emptyDict);
      sub('ACAD_COLOR', emptyDict);
    }
    if (this.ver >= R2007) sub('ACAD_VISUALSTYLE', emptyDict);

    // 색상표 색: 도형이 쓰는 이름의 DBCOLOR가 없으면 ACAD_COLOR 사전에 만든다(R2004+)
    if (this.ver >= R2004) {
      const dh = this.dicts.get('ACAD_COLOR')!;
      const dpo = byH.get(dh)!;
      let entries: Map<string, string> | null = null;
      const need = (c: CadColor | undefined) => {
        if (!c?.name || this.dbColorH.has(c.name.toUpperCase())) return;
        const h = this.alloc();
        const o: GenericObject = { type: 'DBCOLOR', handle: hexOf(h), owner: hexOf(dh), reactors: [hexOf(dh)], color: { ...c } };
        this.objects.push({ o, h });
        byH.set(h, { o, h });
        this.live.add(h);
        this.dbColorH.set(c.name.toUpperCase(), h);
        (entries ??= new Map((dpo.o as DictionaryObject).entries)).set(c.name, hexOf(h));
      };
      for (const b of doc.blocks.values()) {
        for (const e of b.entities) {
          need(e.color);
          if (e.type === 'INSERT') for (const a of e.attribs) need(a.color);
        }
      }
      if (entries) dpo.o = { ...(dpo.o as DictionaryObject), entries };
    }

    // 배치 사전: 쓸 배치로 다시 채운다
    {
      const h = this.dicts.get('ACAD_LAYOUT')!;
      const po = byH.get(h)!;
      const d = po.o as DictionaryObject;
      const entries = new Map<string, string>();
      for (const pl of [...this.layouts].sort((a, b) => a.lay.tabOrder - b.lay.tabOrder)) entries.set(pl.lay.name, hexOf(pl.h));
      po.o = { ...d, entries };
    }
    // 다중선 스타일 Standard
    {
      const h = this.dicts.get('ACAD_MLINESTYLE')!;
      const po = byH.get(h)!;
      const d = po.o as DictionaryObject;
      const entries = new Map(d.entries);
      for (const [name, hs] of entries) {
        const t = byH.get(parseHandle(hs));
        if (t && t.o.type === 'MLINESTYLE') this.mlstyleH.set(name.toUpperCase(), t.h);
      }
      if (!this.mlstyleH.has('STANDARD')) {
        const sh = this.alloc();
        const ms: MLineStyleObject = {
          type: 'MLINESTYLE',
          handle: hexOf(sh),
          owner: hexOf(h),
          reactors: [hexOf(h)],
          name: 'Standard',
          flags: 0,
          description: '',
          fillColor: { aci: 256 },
          startAngle: Math.PI / 2,
          endAngle: Math.PI / 2,
          elements: [
            { offset: 0.5, color: { aci: 256 }, linetype: 'ByLayer' },
            { offset: -0.5, color: { aci: 256 }, linetype: 'ByLayer' },
          ],
        };
        this.objects.push({ o: ms, h: sh });
        byH.set(sh, { o: ms, h: sh });
        this.live.add(sh);
        entries.set('Standard', hexOf(sh));
        this.mlstyleH.set('STANDARD', sh);
      }
      po.o = { ...d, entries };
    }
    // 플롯 스타일 Normal(ACDBPLACEHOLDER)
    {
      const h = this.dicts.get('ACAD_PLOTSTYLENAME')!;
      const po = byH.get(h)!;
      const d = po.o as DictionaryObject;
      let normal = parseHandle(d.entries.get('Normal'));
      if (!byH.has(normal)) {
        normal = this.alloc();
        const ph: GenericObject = { type: 'ACDBPLACEHOLDER', handle: hexOf(normal), owner: hexOf(h), reactors: [hexOf(h)] };
        this.objects.push({ o: ph, h: normal });
        byH.set(normal, { o: ph, h: normal });
        this.live.add(normal);
        const entries = new Map(d.entries);
        entries.set('Normal', hexOf(normal));
        po.o = { ...d, type: 'ACDBDICTIONARYWDFLT', entries, defaultHandle: hexOf(normal) };
      } else if (d.type !== 'ACDBDICTIONARYWDFLT') {
        po.o = { ...d, type: 'ACDBDICTIONARYWDFLT', defaultHandle: hexOf(normal) };
      }
      this.plotStyleNormal = normal;
    }
    // 테이블 스타일: 표가 있으면 ACAD_TABLESTYLE 사전과 Standard가 있어야 한다
    if (this.hasTables) {
      const h = sub('ACAD_TABLESTYLE', emptyDict);
      const po = byH.get(h)!;
      const d = po.o as DictionaryObject;
      let std = 0;
      let first = 0;
      for (const [name, hs] of d.entries) {
        const t = byH.get(parseHandle(hs));
        if (!t || t.o.type !== 'TABLESTYLE') continue;
        if (!first) first = t.h;
        if (name.toUpperCase() === 'STANDARD') std = t.h;
      }
      if (!std && !first) {
        std = this.alloc();
        const ts: GenericObject = { type: 'TABLESTYLE', handle: hexOf(std), owner: hexOf(h), reactors: [hexOf(h)] };
        this.objects.push({ o: ts, h: std });
        byH.set(std, { o: ts, h: std });
        this.live.add(std);
        po.o = { ...d, entries: new Map([...d.entries, ['Standard', hexOf(std)]]) };
      }
      this.tableStyleStd = std || first;
    }
  }

  /** 나눠 쓴 다중 지시선의 확장 사전이거나 그 아래 객체인지 */
  private underLostXdict(o: CadObject): boolean {
    if (!this.lostXdicts.size) return false;
    let cur: CadObject | undefined = o;
    for (let i = 0; cur && i < 64; i++) {
      if (this.lostXdicts.has(cur.handle.toUpperCase())) return true;
      cur = cur.owner ? (this.doc.objects.get(cur.owner) ?? this.doc.objects.get(cur.owner.toUpperCase())) : undefined;
    }
    return false;
  }

  /**
   * 그 판에 없는 스타일(다중 지시선 스타일 R2007부터·테이블 스타일 R2004부터)·밑그림 정의(PDF R2010부터·DWF·DGN R2007부터 — 726차)라 뺄지.
   * 그 판에 원본 본문 그대로 쓰는 다중 지시선·표·밑그림이 있으면 둔다
   */
  private oldKindDropped(o: CadObject): boolean {
    if (o.type === 'MLEADERSTYLE') return this.ver < R2007 && !this.keepOld.MLEADERSTYLE;
    if (o.type === 'TABLESTYLE') return this.ver < R2004 && !this.keepOld.TABLESTYLE;
    if (o.type === 'PDFDEFINITION') return this.ver < R2010 && !this.keepOld.PDFDEFINITION;
    if (o.type === 'DWFDEFINITION' || o.type === 'DGNDEFINITION') return this.ver < R2007 && !this.keepOld[o.type];
    return false;
  }

  /**
   * 726차: 그 판보다 새 종류를 DXF 쓰기(io/dxf/wconvert.ts)처럼 그 판에 있는 꼴로 — 나선(R2007부터)은 스플라인, 메시(R2010부터)는 폴리페이스 메시,
   * 밑그림(PDF R2010부터·DWF·DGN R2007부터)은 뺀다, 호 길이·꺾기 반지름 치수(R2004부터)는 치수 그림 블록 참조. 이 앱은 프록시 그림을 쓰지 않아 그대로 쓰면
   * 옛 AutoCAD·다른 프로그램에서 보이지 않는다(725차 결정). null = 그대로(그 판에 있거나 같은 판 원본 본문 — 그 그림 포함), [] = 뺀다
   */
  private olderForm(e: Entity): Entity[] | null {
    if (this.ver >= kindSince(e) || this.rawFor(e, parseHandle(e.handle))) return null;
    if (e.type === 'SPLINE') {
      // 나선은 스플라인으로 근사한 곡선이라 나선 칸만 뺀다(DXF 쓰기와 같다 — 잃는 값은 io/verloss.ts가 센다)
      const s = { ...e };
      delete s.helix;
      return [s];
    }
    if (e.xdict) this.lostXdicts.add(e.xdict.toUpperCase());
    if (e.type === 'MESH') {
      const pl = meshPolyface(e);
      if (!pl) {
        this.warnType('entity.invalid_dropped', '모양이 잘못된 객체를 쓰지 않았습니다.', e.type);
        return [];
      }
      this.warn('entity.mesh_as_polyface', '이 버전에 없는 MESH를 폴리페이스 메시로 썼습니다.');
      return [pl];
    }
    if (e.type === 'DIMENSION') {
      if (!e.block || !this.block(e.block)) {
        this.warnType('entity.dimension_dropped', '이 버전에 없는 치수 종류에 그림 블록이 없어 쓰지 않았습니다.', e.subtype!);
        return [];
      }
      this.warnType('entity.dimension_as_insert', '이 버전에 없는 치수 종류를 치수 그림 블록의 삽입으로 썼습니다.', e.subtype!);
      return [blockInsert(e, e.block, { x: 0, y: 0, z: 0 })];
    }
    this.warnType('entity.underlay_dropped', '이 버전에 없거나 정의가 없는 밑그림을 쓰지 않았습니다.', e.type);
    return [];
  }

  /** DXF 쓰기의 경고처럼 종류마다 센다(같은 경고 세부·같은 저장 전 확인 줄 — 726차) */
  private warnType(code: string, message: string, type: string): void {
    const w = this.warnings.find((x) => x.code === code);
    if (!w) {
      this.warnings.push({ code, message, count: 1, detail: { items: [type], types: { [type]: 1 } } });
      return;
    }
    w.count = (w.count ?? 1) + 1;
    const d = w.detail as { items: string[]; types: Record<string, number> };
    if (!d.items.includes(type)) d.items.push(type);
    d.types[type] = (d.types[type] ?? 0) + 1;
  }

  /** 모델 값만으로 쓸 수 있는 객체인지 */
  private nativeObjectOk(o: CadObject): boolean {
    switch (o.type) {
      case 'DICTIONARYVAR':
        return !!(o as GenericObject).raw;
      case 'DBCOLOR':
        return !!(o as GenericObject).color;
      case 'RASTERVARIABLES':
      case 'WIPEOUTVARIABLES':
        return !!(o as GenericObject).raw;
      case 'FIELD':
      case 'FIELDLIST':
      case 'DIMASSOC':
        return rawObjectOk(o as GenericObject, this.ver);
      case 'TABLESTYLE':
        // 원본 태그(DXF·DWG 리더·편집)가 없으면 Standard 기본값으로 쓴다
        return true;
      default:
        // 동적 블록 객체·주석 축척 레코드: 원본 태그(DXF·DWG 리더·편집)를 dyncodec·ctxcodec 배치로 쓸 수 있을 때
        if (DYN_TYPES.has(o.type) || CTX_TYPES.has(o.type) || ASSOC_DWG_TYPES.has(o.type)) return rawObjectOk(o as GenericObject, this.ver, this.doc);
        return true;
    }
  }

  /** 확장 자료가 쓰는 앱 이름마다 APPID가 있어야 한다 */
  private planAppIds(): void {
    const need = new Set<string>();
    const add = (xd: XData[] | undefined) => {
      if (xd) for (const x of xd) if (x.app) need.add(x.app);
    };
    for (const list of [this.ltypes, this.dimstyles, this.appids, this.vports, this.views, this.ucss] as PRec<TableRecordBase>[][]) for (const r of list) add(r.rec.xdata);
    // 도면층 투명도·설명과 문자 스타일 글꼴은 확장 자료로 쓴다(tables.ts와 같은 셈)
    for (const l of this.layers) add(layerXData(l.rec));
    for (const s of this.styles) add(styleXData(s.rec));
    for (const pb of this.blocks) {
      add(pb.rec.xdata);
      for (const pe of pb.ents) {
        if (pe.raw) {
          add(pe.e.xdata);
          continue;
        }
        add(pe.e.xdata);
        if (pe.e.type === 'INSERT') for (const a of pe.e.attribs) add(a.xdata);
      }
    }
    for (const po of this.objects) add(po.o.xdata);
    // 배치는 따로 쓴다(799차 — 빠져 있어, 배치에만 적힌 앱의 자료(ANNOALLVISIBLE)가 DWG로 저장하면 사라졌다)
    for (const pl of this.layouts) add(pl.obj?.xdata);
    for (const name of need) {
      const k = tableKey(name);
      if (this.appidH.has(k)) continue;
      const h = this.alloc();
      this.appids.push({ rec: { name, handle: '', flags: 0 }, h });
      this.appidH.set(k, h);
      this.live.add(h);
    }
  }

  /** 엔티티 모드 0인 도형의 소유자(블록 레코드) */
  blockOf(pb: PBlock): number {
    return pb.recH;
  }

  /** R2018 다중선 스타일 요소 선종류 */
  get r2018(): boolean {
    return this.ver >= R2018;
  }
}

export const hexOf = (h: number): string => (h > 0 ? h.toString(16).toUpperCase() : '');

/** DXF에서 읽은 DBCOLOR(원본 태그만 있음)에 색을 채운다: 62 ACI, 420 RGB, 430 이름 */
function dbColorFromRaw(o: CadObject): CadObject {
  const g = o as GenericObject;
  if (o.type !== 'DBCOLOR' || g.color || !g.raw) return o;
  const tag = (c: number) => g.raw!.find((t) => t.code === c)?.value;
  const aci = Number(tag(62) ?? 7);
  const color: CadColor = { aci: Number.isFinite(aci) ? aci : 7 };
  const rgb = tag(420);
  if (rgb !== undefined) color.rgb = Number(rgb) & 0xffffff;
  const name = tag(430);
  if (typeof name === 'string' && name) color.name = name;
  return { ...g, color };
}
