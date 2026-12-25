/**
 * 리더가 채운 문서를 뷰어가 바로 쓸 수 있게 마무리한다.
 * DXF·DWG 리더가 모두 마지막에 부른다.
 * - 빠진 기본 표 항목(도면층 0, 선종류 ByLayer·ByBlock·Continuous, 문자 스타일 Standard)을 채운다.
 * - 모형 공간 블록과 모형 배치를 보장하고, 배치를 탭 순서로 정렬한다(모형이 처음).
 * - entityIndex(핸들 → 객체)를 만든다.
 * - 행 × 열이 한도를 넘거나 문서의 파일에 없는 칸 합이 한도를 넘는 표는 셀 없는 표로 둔다(표 그림 블록은 그대로 그린다 — 35차).
 */
import { TABLE_CELL_LIMIT, tableSizeOk } from './limits';
import {
  type BlockDef,
  type CadColor,
  type CadDocument,
  type DefaultLighting,
  type Entity,
  type Layout,
  type PlotSettings,
  type ViewProjection,
  type XData,
  MODEL_SPACE,
  PAPER_SPACE,
  tableKey,
  v2,
  v3,
} from './model';

/** 앱 표 자료(edit/table/entity.ts TABLE_APP) */
const tableXData = (e: Entity): XData | undefined => e.xdata?.find((q) => q.app.toUpperCase() === 'OPENCAD_TABLE');

/** 표 자료가 적은 칸 수. size 묶음을 찾기만 하고 셀 묶음은 펼치지 않는다. 같은 글자가 여럿이면 가장 큰 값으로 본다 */
function xdataTableCells(x: XData): number {
  let cells = 0;
  const items = x.items;
  for (let i = 0; i + 2 < items.length; i++) {
    if (items[i]!.code !== 1000 || items[i]!.value !== 'size') continue;
    const n = Math.abs(Number(items[i + 1]!.value) * Number(items[i + 2]!.value));
    if (n > cells) cells = n;
  }
  return cells;
}

export function defaultPlotSettings(): PlotSettings {
  return {
    pageSetupName: '',
    printerName: '',
    paperName: '',
    paperWidth: 297,
    paperHeight: 210,
    margins: [0, 0, 0, 0],
    plotOrigin: v2(),
    windowMin: v2(),
    windowMax: v2(),
    scaleNumerator: 1,
    scaleDenominator: 1,
    flags: 0,
    paperUnits: 1,
    rotation: 0,
    plotType: 5,
    styleSheet: '',
    standardScaleType: 16,
  };
}

/**
 * 쓸 음영 플롯 값(R2004+ DXF 76·77·78, DWG BS 셋 — 221차). DXF 참조서 PLOTSETTINGS가 적은 범위(방식 0~3, 해상도 수준 0~5, 사용자 DPI 100~32767)의
 * 정수만 쓰고, 없거나 그 밖이면 전처럼 0(화면표시대로)·2(보통)·300
 */
export function shadePlotOf(p: PlotSettings): [mode: number, resolution: number, dpi: number] {
  return [pickInt(p.shadePlotMode, 0, 3, 0), pickInt(p.shadePlotResolution, 0, 5, 2), pickInt(p.shadePlotDpi, 100, 32767, 300)];
}

/**
 * 뷰포트의 음영 플롯 방식(R2004+ DXF VIEWPORT 170, DWG BS — 228차). DXF 참조서 VIEWPORT가 적은 0~3(PLOTSETTINGS 76과 같은 뜻)의 정수만, 없거나 그 밖이면
 * 전처럼 0(화면표시대로). 4·5(비주얼 스타일·렌더 사전 설정)는 333·348 핸들과 함께여야 뜻이 서서 범위 밖으로 둔다. 리더도 이것으로 걸러 0이 아니면 둔다
 */
export function viewportShadePlotOf(mode: number | undefined): number {
  return pickInt(mode, 0, 3, 0);
}

/** 이 앱이 만든 뷰포트에 쓰는 기본 조명(켜짐·먼 빛 둘·주변광 333333 — AutoCAD가 새 뷰포트에 쓰는 값) */
export const PLAIN_LIGHTING: DefaultLighting = { on: true, type: 1, brightness: 0, contrast: 0, ambient: { aci: 250, rgb: 0x333333 } };

/**
 * 읽은 기본 조명(793차). 파일에 없는 값은 PLAIN_LIGHTING의 것으로 채우고, 모두 그것과 같으면 칸을 두지 않는다(쓰기가 같은 값을 쓴다).
 * 유형은 참조서의 0·1만, 밝기·대비는 유한한 수만 받는다
 */
export function lightingOf(l: Partial<DefaultLighting>): DefaultLighting | undefined {
  const d = PLAIN_LIGHTING;
  const num = (v: number | undefined): number => (v !== undefined && Number.isFinite(v) ? v : 0);
  const out: DefaultLighting = { on: l.on ?? d.on, type: pickInt(l.type, 0, 1, d.type), brightness: num(l.brightness), contrast: num(l.contrast), ambient: l.ambient ?? d.ambient };
  const same = (a: CadColor, b: CadColor): boolean => a.rgb === b.rgb && !a.name && (a.rgb !== undefined || a.aci === b.aci);
  if (out.on === d.on && out.type === d.type && !out.brightness && !out.contrast && same(out.ambient, d.ambient)) return undefined;
  return out;
}

/** 이 앱이 만든 뷰포트의 주 격자선 사이 칸 수(GRIDMAJOR의 처음 값) */
const GRID_MAJOR = 5;
/** 읽은 GRIDMAJOR(DXF 61 — 794차). 도움말의 범위 1~100 밖이거나 처음 값이면 칸을 두지 않는다 */
export const gridMajorRead = (n: number | undefined): number | undefined => (n !== undefined && Number.isInteger(n) && n >= 1 && n <= 100 && n !== GRID_MAJOR ? n : undefined);
/** 쓸 GRIDMAJOR */
export const gridMajorOf = (n: number | undefined): number => gridMajorRead(n) ?? GRID_MAJOR;
/** 읽은 UCS 직교 유형: 참조서의 1~6만. 0(직교가 아님)과 범위 밖은 칸을 두지 않는다 */
export const ucsOrthoRead = (n: number): number | undefined => (n >= 1 && n <= 6 ? n : undefined);

/** 도면층의 재질 핸들. 이 도면의 MATERIAL 객체를 가리킬 때만(다른 도면에서 온 핸들이 엉뚱한 객체를 가리키지 않게 — 793차) */
export function layerMaterial(doc: CadDocument, handle: string | undefined): string | undefined {
  return handle && doc.objects.get(handle)?.type === 'MATERIAL' ? handle : undefined;
}

/**
 * 명명된 뷰의 렌더 모드(R2000+ DXF VIEW 281, DWG RC — 232차). DXF 참조서 VIEW가 적은 0~6(SHADEMODE와 같은 값)의 정수만, 없거나 그 밖이면
 * 전처럼 0(2D 최적화). 리더도 이것으로 걸러 0이 아니면 둔다
 */
export function viewRenderModeOf(mode: number | undefined): number {
  return pickInt(mode, 0, 6, 0);
}

/**
 * 명명된 뷰의 보기 모드·렌즈·앞뒤 자르기(DXF VIEW 71·42·43·44, DWG 보기 모드 비트 넷·BD 셋 — 233차). 칸마다 보기 모드는 VIEWMODE 비트(1·2·4·8·16)의
 * 0~31 정수, 렌즈 길이는 양수 유한, 자르기 면 거리는 유한일 때만 그 값이고, 없거나 그 밖이면 전처럼 0·50·0·0(이 앱이 써 온 상수)
 */
export function viewProjectionOf(p: ViewProjection | undefined): ViewProjection {
  const lens = p?.lensLength;
  return {
    viewMode: pickInt(p?.viewMode, 0, 31, 0),
    lensLength: lens !== undefined && Number.isFinite(lens) && lens > 0 ? lens : 50,
    frontClip: finiteOr(p?.frontClip, 0),
    backClip: finiteOr(p?.backClip, 0),
  };
}

/**
 * 리더가 뷰 레코드에 둘 묶음(233차): viewProjectionOf로 거른 값이 넷 모두 기본(0·50·0·0)이면 undefined(칸 없음 — 이 앱이 만든 뷰를 다시 읽은 모델·새 도면 바이트 그대로),
 * 하나라도 다르면 넷을 함께 둔다
 */
export function viewProjectionRead(p: ViewProjection): ViewProjection | undefined {
  const q = viewProjectionOf(p);
  return q.viewMode === 0 && q.lensLength === 50 && q.frontClip === 0 && q.backClip === 0 ? undefined : q;
}

/**
 * UCS 표 레코드의 고도(R2000+ DXF UCS 146, DWG Y 축 뒤 BD — 235차). DXF 참조서 UCS가 범위를 적지 않아 유한한 수면 그 값, 없거나 유한하지 않으면
 * 전처럼 0(이 앱이 써 온 상수). 리더도 이것으로 걸러 0이 아니면 둔다
 */
export function ucsElevationOf(elevation: number | undefined): number {
  return finiteOr(elevation, 0);
}

/**
 * 쓸 플롯 뷰(DXF PLOTSETTINGS 6, DWG R2000 글·R2004+ VIEW 레코드 핸들 — 229차). 플롯 설정의 이름이 쓰는 VIEW 표(views — 쓰기 문맥이 정한 레코드와 핸들)에
 * 있으면(대소문자 가리지 않음) 그 레코드, 이름이 없거나 표에 없으면 undefined(전처럼 ''·핸들 0). 뷰를 지우거나 이름을 바꾸면 가리킬 것이 없어 빈 이름이 된다
 */
export function plotViewOf<T extends { rec: { name: string } }>(p: PlotSettings, views: readonly T[]): T | undefined {
  const name = p.plotViewName;
  if (!name) return undefined;
  const k = tableKey(name);
  return views.find((v) => v.rec.name !== '' && tableKey(v.rec.name) === k);
}

/** min~max의 정수면 그 값, 아니면 def */
function pickInt(v: number | undefined, min: number, max: number, def: number): number {
  return Number.isInteger(v) && v! >= min && v! <= max ? v! : def;
}

/** 유한한 수면 그 값, 아니면 def */
function finiteOr(v: number | undefined, def: number): number {
  return v !== undefined && Number.isFinite(v) ? v : def;
}

export function defaultLayout(name: string, blockName: string, tabOrder: number): Layout {
  return {
    name,
    handle: '',
    tabOrder,
    blockRecord: '',
    blockName,
    flags: 0,
    limitsMin: v2(),
    limitsMax: v2(420, 297),
    insertionBase: v3(),
    extMin: v3(1e20, 1e20, 1e20),
    extMax: v3(-1e20, -1e20, -1e20),
    elevation: 0,
    ucsOrigin: v3(),
    ucsXAxis: v3(1, 0, 0),
    ucsYAxis: v3(0, 1, 0),
    plot: defaultPlotSettings(),
  };
}

function ensureBlock(doc: CadDocument, name: string): BlockDef {
  const key = tableKey(name);
  let b = doc.blocks.get(key);
  if (!b) {
    b = { name, handle: '', recordHandle: '', basePoint: v3(), flags: 0, entities: [] };
    doc.blocks.set(key, b);
  }
  return b;
}

function indexEntity(index: Map<string, Entity>, e: Entity): void {
  if (e.handle) index.set(e.handle, e);
  if (e.type === 'INSERT') for (const a of e.attribs) if (a.handle) index.set(a.handle, a);
}

export function finalizeDocument(doc: CadDocument): CadDocument {
  if (!doc.layers.has('0')) {
    doc.layers.set('0', {
      name: '0',
      handle: '',
      flags: 0,
      color: { aci: 7 },
      off: false,
      frozen: false,
      locked: false,
      linetype: 'Continuous',
      lineweight: -3,
      plot: true,
      transparency: 255,
    });
  }
  for (const name of ['ByBlock', 'ByLayer', 'Continuous']) {
    if (!doc.linetypes.has(tableKey(name))) {
      doc.linetypes.set(tableKey(name), {
        name,
        handle: '',
        flags: 0,
        description: name === 'Continuous' ? 'Solid line' : '',
        patternLength: 0,
        elements: [],
      });
    }
  }
  if (!doc.textStyles.has('STANDARD')) {
    doc.textStyles.set('STANDARD', {
      name: 'Standard',
      handle: '',
      flags: 0,
      height: 0,
      widthFactor: 1,
      oblique: 0,
      generation: 0,
      lastHeight: 2.5,
      font: 'txt',
      bigFont: '',
    });
  }

  ensureBlock(doc, '*Model_Space');

  // 배치: 모형이 없으면 만들고, 블록 이름을 대문자 키와 맞춘다.
  const layouts = doc.layouts;
  if (!layouts.some((l) => tableKey(l.blockName) === MODEL_SPACE)) {
    layouts.push(defaultLayout('Model', '*Model_Space', 0));
  }
  if (!layouts.some((l) => tableKey(l.blockName) !== MODEL_SPACE)) {
    const ps = [...doc.blocks.values()].find((b) => tableKey(b.name) === PAPER_SPACE);
    if (ps) layouts.push(defaultLayout('Layout1', ps.name, 1));
  }
  layouts.sort((a, b) => {
    const am = tableKey(a.blockName) === MODEL_SPACE ? 0 : 1;
    const bm = tableKey(b.blockName) === MODEL_SPACE ? 0 : 1;
    return am - bm || a.tabOrder - b.tabOrder;
  });

  const index = doc.entityIndex;
  index.clear();
  let bigTables = 0;
  // 파일에 없는 칸의 합. 크기 값 몇 바이트로 표를 고르거나 저장할 때 칸마다 객체를 만들게 하므로 문서 하나로 묶는다
  let missing = 0;
  const overBudget = (cells: number, inFile: number): boolean => {
    const empty = cells - inFile;
    if (empty <= 0) return false;
    if (missing + empty > TABLE_CELL_LIMIT) return true;
    missing += empty;
    return false;
  };
  for (const b of doc.blocks.values()) {
    for (const e of b.entities) {
      indexEntity(index, e);
      if (e.type === 'ACAD_TABLE') {
        // 행·열은 파일에서 읽은 수이고 편집·저장이 셀마다 객체를 만든다. 표 자료의 크기는 세지 않는다:
        // 낡은 표 자료가 실제 셀을 지우면 안 되고, 크기가 다른 표 자료는 tableDataOf가 머리 값만 읽는다
        if (tableSizeOk(e.rows, e.columns) && !overBudget(e.rows * e.columns, Math.max(e.cells?.length ?? 0, tableXData(e)?.items.length ?? 0))) continue;
        bigTables++;
        e.rows = 0;
        e.columns = 0;
        e.rowHeights = [];
        e.columnWidths = [];
        delete e.cells;
      } else if (e.type === 'INSERT' && e.xdata) {
        const x = tableXData(e);
        if (x && overBudget(xdataTableCells(x), x.items.length)) {
          bigTables++;
          e.tableTooLarge = true;
        }
      }
    }
  }
  if (bigTables) doc.warnings.push({ code: 'table.too_large', message: '행과 열이 너무 많은 표는 표로 고칠 수 없게 하고 그림만 보여 줍니다.', count: bigTables });
  return doc;
}
