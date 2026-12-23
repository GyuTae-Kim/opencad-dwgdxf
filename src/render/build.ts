/**
 * 장면 빌더: 공간(모형·배치 블록)의 객체를 표시 목록으로 바꾼다.
 * 블록 참조는 펼치고(중첩 16단계까지), 도면층 0·ByBlock 상속, 선종류, 문자, 해치를 처리한다.
 */
import type {
  AttribEntity,
  BlockDef,
  CadColor,
  CadDocument,
  DictionaryObject,
  DimStyle,
  DimensionEntity,
  Entity,
  HatchEntity,
  InsertEntity,
  LeaderEntity,
  Linetype,
  MLeaderEntity,
  MLineEntity,
  MLineStyleObject,
  SortEntsTableObject,
  SpatialFilterObject,
  TextEntity,
  TextStyle,
  UnderlayDefObject,
  UnderlayEntity,
  UnknownEntity,
  Vec2,
  Vec3,
} from '../core/model';
import { BYBLOCK, BYLAYER, isPaperView, normalizeHandle, tableKey } from '../core/model';
import { lwCount } from '../core/lwpoly';
import { SCENE_BLOCK_TAIL, SPLINE_MAX_DEGREE, blockWorkLimit, hatchFillWorkLimit, minsertGrid, sceneWorkLimit } from '../core/limits';
import { ACI_RGB } from '../core/color';
import { type FrameKind, frameSetting } from '../core/framevars';
import {
  type Mat,
  apply,
  applyDir,
  applyXY,
  identity,
  mat,
  maxStretch,
  multiply,
  multiplyInto,
  ocsMatrix,
  planarScale,
  rotationZ,
  scaling,
  setRotationZ,
  setScaling,
  setTranslation,
  translation,
  withOcs,
} from '../geom/matrix';
import { type CurveFocus, type FitWork, TAU, arcPoints, bulgeArc, bulgePoints, ccwSweep, fitPointsCurve, focusPoints, interpolateFitPoints, nurbsPoints } from '../geom/curves';
import { type DashPattern, type DashWork, dashPolyline, patternChars, subPath } from './linetype';
import { DisplayListBuilder, type DisplayList, type SnapshotView, type XrefBy, clipConvex } from './displaylist';
import { ColorKind, type LayerState, type StyleSpec, STYLE_FLAG_FIELD, STYLE_FLAG_NO_PLOT, STYLE_FLAG_UNSEEN, StyleTable, WidthKind, hiddenStyleSpec, layerStates, plotStyleNames } from './styles';
import { coverTriangles, ringsCross } from './hatchcover';
import { HATCH_LINE_LIMIT, type LoopWork, clipLoopsToRect, hatchRings, islandLoops, patternSegments, spreadPattern, triangulateLoops, userPattern } from './hatch';
import { builtinArrow } from './arrows';
import { boundaryEdges, contourSegments, openRing, stripOutline, textLineBoxes } from './fillmode';
import { type Affine, type TextEngine, type TextLayout, affMul } from '../text/layout';
import { type ShxFont, ShxRunner } from '../text/shx';
import { parseProxyGraphics } from './proxy';
import { type DimensionGeometry, generateDimensionGeometry } from '../edit/dim/generate';
import { tablePicture } from '../edit/table/build';
import { dimKindName, storedDimensionText } from '../edit/dim/format';
import { dimArrowNames, dimStyleOf, linearFactor, rawDimVars } from '../edit/dim/vars';
import { arcTextDrawParts, arcTextUseProxy } from './arctext';
import { codepageToEncoding, decoderFor } from '../core/codepage';
import { mlineDrawing } from '../edit/mline/draw';
import { toleranceLayout } from '../edit/annot/tolerance';
import { breakRuns } from '../edit/annot/mleader';
import { filterBoundary } from '../edit/xclip';
import { modelLtFactor } from '../edit/annoscale/vars';
import { type AnnoDisplay, annoDisplayFor } from '../edit/annoscale/view';
import { columnWrapWidth, memberColumnWidths } from '../edit/util/mtextcols';
import { fitCount, leaderVertices, splineCtrl } from '../core/flat3';

export interface BuildOptions {
  text: TextEngine;
  /** 파일이 연결된 래스터 이미지 열쇠(imageKey) */
  images?: ReadonlySet<string>;
  /** 선종류 축척에 곱할 값(PSLTSCALE: 배치 뷰포트에서 무늬를 종이 단위로 맞출 때 1 / 뷰포트 축척). 없으면 모형 공간은 MSLTSCALE × 주석 축척, 나머지는 1 */
  ltFactor?: number;
  /** 파일이 연결된 PDF 페이지(pdfUnderlayKey → 페이지 폭·높이, 인치) */
  pdfPages?: ReadonlyMap<string, readonly [number, number]>;
  /**
   * 설정으로 숨긴 테두리(IMAGEFRAME · WIPEOUTFRAME · XCLIPFRAME · PDFFRAME 0)도 STYLE_FLAG_UNSEEN 스타일로 넣는다. 고르기 형상용이다: 숨긴 테두리도
   * 눌러 고를 수 있고 고르면 보인다(766차, AutoCAD FRAMESELECTION의 처음 값)
   */
  hiddenFrames?: boolean;
  /** 숨긴 최상위 객체(HIDEOBJECTS·ISOLATEOBJECTS) */
  hidden?: ReadonlySet<string>;
  /** 곡선 정밀도(도면 단위). 없으면 도면 범위로 정한다 */
  tolerance?: number;
  /**
   * 확대해 보는 네모(월드 [x0, y0, x1, y1], 757차 세부 장면). 이 안의 곡선은 조각 수 상한에 걸려도 tolerance를 지키고, 선분은 네모에 걸친 데만
   * 네모 가운데를 원점으로 담는다(묶음 원점이 먼 큰 객체의 float32 반올림이 확대에서 보이지 않게). buildRegion과 함께 쓴다
   */
  focus?: [number, number, number, number];
  /** 해치 무늬 선 상한 */
  hatchLineLimit?: number;
  /** 해치 무늬를 이 영역(월드 [x0, y0, x1, y1]) 안만 그린다(확대한 세부 장면 — 촘촘한 해치를 원래 간격으로) */
  hatchRegion?: [number, number, number, number];
  /** 블록을 펼쳐 그리는 일의 한도(시험용 — 기본은 도면 객체 수로 정한다, core/limits.ts) */
  blockWorkLimit?: number;
  /** 장면 조각 수 한도(시험용 — 기본 sceneWorkLimit(객체 수)) */
  scenePieceLimit?: number;
  /** 주석 축척 이름(주석 객체를 그 축척의 표현으로 그린다). 없으면 공간에 맞게(모형 CANNOSCALE, 배치 1:1), null이면 고르지 않는다 */
  annoScale?: string | null;
  /** ANNOALLVISIBLE(0이면 그 축척을 지원하지 않는 주석 객체를 숨긴다). 없으면 그 탭의 값 */
  annoAllVisible?: boolean;
  /** 공간에 바로 놓인 ByBlock 객체의 선종류(다른 도면에 부착한 참조로 그릴 때 — render/xrefdress.ts). 없으면 Continuous */
  byBlock?: string;
  /** 장면 만들기 진행률(0~1, 최상위 객체 기준으로 약 50번) */
  onProgress?: (fraction: number) => void;
  /** 객체 상자를 형식 배열(list.packed)로만 만든다(워커 → 메인 전송용, list.entities는 빈 배열) */
  packBoxes?: boolean;
  /**
   * 점진 빌드: 만드는 동안 지금까지 마감한 객체의 그림을 미리 보기 조각으로 넘긴다(처음 약 0.25초, 그 뒤 약 1초마다, 끝에 한 번 더).
   * 조각은 묶음 하나(좌표는 partialView.origin 기준)라 화면이 바로 그릴 수 있다. 최종 표시 목록은 넘기지 않을 때와 같다.
   */
  onPartial?: (part: PartialScene) => void;
  /** 미리 보기 화면: 조각 좌표 원점(보통 첫 화면 가운데)과, 있으면 보이지 않을 것을 뺄 범위·배율 */
  partialView?: PartialView;
  /** 조각 사이 시간(ms, 시험용 — 기본은 처음 250, 그 뒤 1000) */
  partialInterval?: number;
}

export interface PartialView extends SnapshotView {
  origin: readonly [number, number];
}

/** 점진 빌드의 미리 보기 조각(화면에 먼저 그리는 그림) */
export interface PartialScene {
  /** 묶음 하나와 글리프(객체 상자 없음) */
  list: DisplayList;
  /** 지금까지의 스타일 표(조각마다 처음부터 — 뒤 조각일수록 길다) */
  styles: StyleSpec[];
  layers: LayerState[];
}

export interface SpaceScene {
  list: DisplayList;
  styles: StyleTable;
  layers: LayerState[];
  layerIndex: Map<string, number>;
  warnings: { code: string; count: number; detail?: Record<string, unknown> }[];
  /** 만든 일의 양: 블록 펼침 일(core/limits.ts), 조각 수, 표시 목록을 만드는 동안 잡은 바이트의 최댓값 */
  stats: { blockWork: number; pieces: number; peakBytes: number };
  /** 주석 객체 수(배치 뷰포트마다 다른 축척의 장면이 필요한지 가린다) */
  annotative?: number;
}

interface ColorSpec {
  kind: ColorKind;
  value: number;
}

interface Ctx {
  m: Mat;
  /** 도면층 0 객체가 따를 도면층(블록 참조의 도면층) */
  layer: number | null;
  byColor: ColorSpec;
  byLinetype: string;
  byLineweight: { kind: WidthKind; value: number };
  byAlpha: number;
  freeze: number[];
  depth: number;
  chain: string[];
  /** 치수 블록 안: 객체 자신의 OCS를 쓰지 않는다 */
  dimBlock: boolean;
  /** 블록 안의 ATTDEF는 그리지 않는다(상수 속성 제외) */
  inBlock: boolean;
  z0: number;
  z1: number;
}

interface Resolved {
  style: number;
  linetype: string;
  ltscale: number;
  layer: number;
}

const MAX_DEPTH = 16;

export class SceneBuilder {
  readonly styles = new StyleTable();
  readonly layers: LayerState[];
  readonly layerIndex: Map<string, number>;
  private out!: DisplayListBuilder;
  private tol = 0.01;
  private ltscale = 1;
  /** $LTSCALE(ltFactor를 곱하기 전) */
  private readonly globalLt: number;
  private readonly warn = new Map<string, number>();
  /**
   * 블록 펼침 일(35차, core/limits.ts): 끝난 최상위 블록들의 조각 수, 지금 최상위 블록이 시작할 때의 조각 수, 찾아간 칸·객체 수.
   * 최상위 객체 자체는 세지 않는다(큰 평면 도면은 줄지 않는다)
   */
  private blockLimit = 0;
  /** 도면 객체 수로 정한 장면 일 한도(sceneWorkLimit) */
  private sceneWork = 0;
  private blockPieces = 0;
  private blockBase = 0;
  private blockVisits = 0;
  private blockCut = false;
  private pieceCut = false;
  /** piecesSpent가 처음 넘긴 때의 장면 일 */
  private pieceCutAt = 0;
  /**
   * 지금 객체가 조각 없이 시간을 쓴 일(문자 배치, 해치 고리·무늬 계산, 프록시 해석, 치수 변수 훑기 — 단위는 조각 하나 그리는 시간쯤).
   * 낸 조각보다 많은 만큼만 일에 더한다(그림을 내는 정상 객체는 일이 늘지 않는다)
   */
  private prepWork = 0;
  private readonly sortCache = new Map<string, Entity[]>();
  /** 치수 블록이 없는 치수를 그릴 때 만든 화살촉 블록(도면에 없는 AutoCAD 기본 화살촉) */
  private readonly genBlocks = new Map<string, BlockDef>();
  private readonly styleByHandle = new Map<string, TextStyle>();
  private readonly mlineStyles = new Map<string, MLineStyleObject>();
  private readonly blockByRecord = new Map<string, BlockDef>();
  private pdmode = 0;
  private pdsize = 0;
  /** 이름 있는 플롯 스타일 핸들 → 이름 */
  private readonly plotStyleNames: Map<string, string>;
  /** ATTDISP: 0 모두 숨김, 1 보통(숨김 속성은 숨김), 2 모두 보임 */
  private attmode = 1;
  private fill = true;
  /** QTEXTMODE: 문자를 테두리 사각형으로 */
  private qtext = false;
  /** TEXTFILL: 윤곽 글꼴 문자를 채운다(0이면 윤곽선, FILLMODE 0도 윤곽선) */
  private textFill = true;
  /** 윤곽 글꼴 글자의 윤곽선 선분(채우기를 끈 그리기용) */
  private readonly glyphOutlines = new WeakMap<object, Float32Array>();
  private extentSize = 100;
  /** 임시 행렬(블록 참조·여러 줄 문자의 변환을 만들 때만 잠깐 쓴다 — 재귀 호출 전에 다 쓴다) */
  private readonly scratch: Mat[] = Array.from({ length: 6 }, () => new Float64Array(12));
  /** 지금 객체를 시작할 때의 effort(children). 객체 안에서 블록을 다시 펼칠 때 준비 일을 정산한다 */
  private entityBase = 0;
  /** 깊이별 블록 참조 행렬(insert) */
  private readonly depthMats: Mat[] = Array.from({ length: MAX_DEPTH }, () => new Float64Array(12));
  /** 확장 사전 핸들 → 자르기 필터(없으면 null) */
  private readonly xclipFilters = new Map<string, SpatialFilterObject | null>();
  /** 필터 사전(ACAD_FILTER) → SPATIAL 항목 핸들 */
  private readonly filterSpatial = new Map<string, string | undefined>();
  /** R2000~R2013 꼴 여러 단 문자의 다른 단 → 단 폭(처음 찾을 때 만들고, 색인 수가 바뀐 뒤 못 찾으면 다시) */
  private memberWidths: { size: number; map: Map<string, number> } | null = null;

  constructor(
    private readonly doc: CadDocument,
    private readonly opt: BuildOptions,
  ) {
    // 스타일 0번은 숨김(편집할 때 옛 그림을 가리는 데 쓴다)
    this.styles.intern(hiddenStyleSpec());
    const ls = layerStates(doc);
    this.layers = ls.states;
    this.layerIndex = ls.indexOf;
    for (const s of doc.textStyles.values()) if (s.handle) this.styleByHandle.set(s.handle, s);
    for (const o of doc.objects.values()) if (o.type === 'MLINESTYLE') {
      const ms = o as MLineStyleObject;
      this.mlineStyles.set(ms.handle, ms);
      this.mlineStyles.set('NAME:' + tableKey(ms.name), ms);
    }
    let entities = 0;
    for (const b of doc.blocks.values()) {
      entities += b.entities.length;
      if (b.recordHandle) this.blockByRecord.set(b.recordHandle, b);
    }
    this.blockLimit = opt.blockWorkLimit ?? blockWorkLimit(entities);
    this.sceneWork = sceneWorkLimit(entities);
    for (const r of doc.blockRecords.values()) {
      const b = doc.blocks.get(tableKey(r.name));
      if (b && r.handle) this.blockByRecord.set(r.handle, b);
    }
    const num = (k: string, d: number) => {
      const v = doc.header.get(k);
      return typeof v === 'number' && Number.isFinite(v) ? v : d;
    };
    this.globalLt = num('$LTSCALE', 1) || 1;
    this.ltscale = this.globalLt * (opt.ltFactor && opt.ltFactor > 0 ? opt.ltFactor : 1);
    this.plotStyleNames = plotStyleNames(doc);
    this.pdmode = num('$PDMODE', 0);
    this.attmode = num('$ATTMODE', 1);
    this.pdsize = num('$PDSIZE', 0);
    this.fill = num('$FILLMODE', 1) !== 0;
    this.qtext = num('$QTEXTMODE', 0) !== 0;
    this.textFill = num('$TEXTFILL', 1) !== 0;
  }

  /**
   * 그리기 알림(객체를 어떻게 그렸는지 — 「…로 그렸습니다」): 객체를 그리는 동안은 따로 쌓고, 최상위 객체를 마감할 때 그 객체가 표시 목록에
   * 들어가면 옮긴다(532차 — 494·497차 판정 dropIfBeyond가 그린 뒤에 와서, 빼는 객체에도 「그렸습니다」가 entity.failed와 함께 세어졌다)
   */
  private static readonly DRAW_NOTES: ReadonlySet<string> = new Set([
    'spline.degree_limited',
    'spline.fit_limited',
    'linetype.dash_limited',
    'dimension.generated',
    'dimension.simple',
    'table.generated',
    'hatch.fill_limited',
    'hatch.pattern_truncated',
    'ole.frame_only',
  ]);
  private readonly drawNote = new Map<string, number>();

  private warnInc(code: string, n = 1): void {
    const map = SceneBuilder.DRAW_NOTES.has(code) ? this.drawNote : this.warn;
    map.set(code, (map.get(code) ?? 0) + n);
  }

  /** 쌓아 둔 그리기 알림을 경고 표로 옮긴다 */
  private flushDrawNotes(): void {
    if (!this.drawNote.size) return;
    for (const [code, n] of this.drawNote) this.warn.set(code, (this.warn.get(code) ?? 0) + n);
    this.drawNote.clear();
  }

  /** 새 표시 목록을 만들 때 한도를 다시 센다 */
  private resetLimits(): void {
    this.blockPieces = this.blockBase = this.blockVisits = 0;
    this.blockCut = this.pieceCut = false;
  }

  /** 지금까지 쓴 블록 펼침 일 */
  private get blockWork(): number {
    return this.blockPieces + this.blockVisits + this.out.effort - this.blockBase;
  }

  /** 해치 무늬와 대시를 낮추는 장면 일 한도. 표시 목록 메모리 공식(core/limits.ts)과 같은 단위라 글리프는 조각 3개 몫이다 */
  private get sceneLimit(): number {
    return this.opt.scenePieceLimit ?? Math.min(this.sceneWork, this.blockLimit);
  }

  /**
   * 블록과 치수를 끊는 장면 일 한도. 객체가 빠지는 자리라 sceneLimit보다 꼬리만큼 높다: 앞의 합법 해치가 장면 일을 써도 뒤의 블록과 치수는 그린다.
   * 기준은 무늬를 낮추기 시작한 때의 일이라 마지막 해치가 넘친 몫을 꼬리에서 깎지 않고, 아직 낮추지 않았으면 sceneLimit이라 대시 일을 한도 바로 아래로 맞춰도 꼬리를 넘지 못한다
   */
  private get blockSceneLimit(): number {
    return this.opt.scenePieceLimit ?? Math.min(this.sceneWork, (this.pieceCut ? this.pieceCutAt : this.sceneLimit) + SCENE_BLOCK_TAIL);
  }

  /** 블록 펼침 일을 다 썼거나 장면 일이 블록을 끊는 한도를 넘었는지. 처음 넘을 때 한 번 경고한다 */
  private blockSpent(): boolean {
    if (this.blockCut) return true;
    if (this.blockWork <= this.blockLimit && this.out.effort <= this.blockSceneLimit) return false;
    this.blockCut = true;
    this.warnInc('block.expansion_limit');
    return true;
  }

  /** 블록을 더 펼치지 않는다: 한도에 닿았거나 지금 객체가 메모리 부족으로 빠진다 */
  private get blockStop(): boolean {
    return this.blockSpent() || this.out.full;
  }

  /** 객체 하나를 마쳤다(before = 그리기 전 effort): 낸 조각보다 많이 쓴 준비 일을 더한다 */
  private settleWork(before: number): void {
    const rest = this.prepWork - (this.out.effort - before);
    this.prepWork = 0;
    if (rest > 0) this.blockVisits += rest;
  }

  /** 조각을 내지 않고 든 일을 장면 일에 더한다(before = 시작할 때 effort). 낸 조각보다 많은 만큼만 더하므로 그림을 내는 정상 객체의 일은 늘지 않는다 */
  private settleIdle(work: number, before: number): void {
    const rest = work - (this.out.effort - before);
    if (rest > 0) this.out.addWork(rest);
  }

  /** 장면 일이 한도를 넘었는지(넘으면 해치 무늬·대시를 더 펼치지 않는다). 처음 넘을 때 한 번 경고한다 */
  private piecesSpent(): boolean {
    if (this.pieceCut) return true;
    if (this.out.effort <= this.sceneLimit) return false;
    this.pieceCut = true;
    this.pieceCutAt = this.out.effort;
    this.warnInc('scene.piece_limit');
    return true;
  }

  /** 원래 이름 → 도면층 번호(대문자로 바꾸는 일을 객체마다 하지 않게) */
  private readonly layerByName = new Map<string, number>();

  private layerOf(name: string): number {
    const hit = this.layerByName.get(name);
    if (hit !== undefined) return hit;
    const i = this.layerIndex.get(tableKey(name));
    if (i !== undefined) {
      this.layerByName.set(name, i);
      return i;
    }
    // 정의되지 않은 도면층: 새로 만든다(색 7, 켜짐)
    const idx = this.layers.length;
    this.layers.push({ name, rgb: 0, aci: 7, hasRgb: false, on: true, frozen: false, lineweight: -3, transparency: 255, plot: true });
    this.layerIndex.set(tableKey(name), idx);
    return idx;
  }

  // -------------------------------------------------------------------------
  // 특성 해석
  // -------------------------------------------------------------------------

  /** 공간에 바로 놓인 ByBlock 객체가 따를 특성: 색 7 · 기본 굵기 · 불투명. 부착한 참조의 장면이면 스타일 표가 부착한 객체의 것으로 푼다(763차) */
  private get topBy(): Pick<Ctx, 'byColor' | 'byLinetype' | 'byLineweight' | 'byAlpha'> {
    return { byColor: { kind: ColorKind.Block, value: 7 }, byLinetype: this.opt.byBlock ?? 'Continuous', byLineweight: { kind: WidthKind.Block, value: 0 }, byAlpha: -2 };
  }

  private effLayer(e: { layer: string }, ctx: Ctx): number {
    if (ctx.layer !== null && e.layer === '0') return ctx.layer;
    return this.layerOf(e.layer);
  }

  private colorSpec(c: CadColor, layer: number, ctx: Ctx): ColorSpec {
    if (c.rgb !== undefined && c.aci !== BYBLOCK && c.aci !== BYLAYER) return { kind: ColorKind.Rgb, value: c.rgb };
    if (c.rgb !== undefined && c.aci === BYLAYER && c.rgb !== 0) return { kind: ColorKind.Rgb, value: c.rgb };
    if (c.aci === BYLAYER || c.aci === 257) return { kind: ColorKind.Layer, value: layer };
    if (c.aci === BYBLOCK) return ctx.byColor;
    return { kind: ColorKind.Aci, value: c.aci };
  }

  /**
   * 자주 쓰는 스타일 캐시: 도면층 번호 → 색 값 → (색 종류·선 굵기·투명도) → 스타일 번호.
   * 동결 목록·플롯 스타일·표지가 없는 경우(대부분의 객체)에만 쓴다. intern 열쇠 문자열을 객체마다 만들지 않는다.
   */
  private readonly fastStyles: (Map<number, Map<number, number>> | undefined)[] = [];
  /** 동결 목록(블록 참조 도면층 사슬)을 하나로 모은다: 부모 목록 → 도면층 → 자식 목록. 같은 사슬이면 같은 배열이다 */
  private readonly freezeChild = new Map<readonly number[], Map<number, number[]>>();
  /** 모은 동결 목록 → 번호(빠른 스타일 캐시 열쇠, 빈 목록은 0) */
  private readonly freezeIds = new Map<readonly number[], number>();
  /** 동결 목록 번호별 빠른 스타일 캐시(0은 fastStyles) */
  private readonly fastStylesFrozen: (Map<number, Map<number, number>> | undefined)[][] = [];

  private freezeWith(parent: number[], layer: number): number[] {
    if (parent.includes(layer)) return parent;
    let byLayer = this.freezeChild.get(parent);
    if (!byLayer) this.freezeChild.set(parent, (byLayer = new Map()));
    let child = byLayer.get(layer);
    if (!child) {
      child = [...parent, layer];
      byLayer.set(layer, child);
      this.freezeIds.set(child, this.freezeIds.size + 1);
    }
    return child;
  }
  /** 도면층 번호 → ByLayer 선종류 */
  private readonly layerLinetypes: (string | undefined)[] = [];

  private layerLinetype(layer: number): string {
    let lt = this.layerLinetypes[layer];
    if (lt === undefined) {
      lt = this.layers[layer] ? (this.doc.layers.get(tableKey(this.layers[layer]!.name))?.linetype ?? 'Continuous') : 'Continuous';
      this.layerLinetypes[layer] = lt;
    }
    return lt;
  }

  private resolve(e: Entity | { layer: string; color: CadColor; linetype: string; lineweight: number; ltscale: number; transparency: number }, ctx: Ctx, override?: { color?: CadColor; flags?: number }): Resolved {
    const layer = this.effLayer(e, ctx);
    // 색(colorSpec과 같은 규칙, 객체를 만들지 않는다)
    const c = override?.color ?? e.color;
    let ck: ColorKind;
    let cv: number;
    if (c.rgb !== undefined && c.aci !== BYBLOCK && c.aci !== BYLAYER) {
      ck = ColorKind.Rgb;
      cv = c.rgb;
    } else if (c.rgb !== undefined && c.aci === BYLAYER && c.rgb !== 0) {
      ck = ColorKind.Rgb;
      cv = c.rgb;
    } else if (c.aci === BYLAYER || c.aci === 257) {
      ck = ColorKind.Layer;
      cv = layer;
    } else if (c.aci === BYBLOCK) {
      ck = ctx.byColor.kind;
      cv = ctx.byColor.value;
    } else {
      ck = ColorKind.Aci;
      cv = c.aci;
    }
    let wk: WidthKind;
    let wv: number;
    if (e.lineweight === -1) {
      wk = WidthKind.Layer;
      wv = layer;
    } else if (e.lineweight === -2) {
      wk = ctx.byLineweight.kind;
      wv = ctx.byLineweight.value;
    } else if (e.lineweight === -3 || e.lineweight < 0) {
      wk = WidthKind.Default;
      wv = 0;
    } else {
      wk = WidthKind.Value;
      wv = e.lineweight;
    }
    let alpha = e.transparency;
    if (alpha === -2) {
      alpha = ctx.byAlpha;
      if (alpha === -3 - layer) alpha = -1;
    }
    let lt = e.linetype || 'ByLayer';
    if (lt === 'ByLayer') lt = this.layerLinetype(layer);
    else {
      const ltu = lt.toUpperCase();
      if (ltu === 'BYLAYER') lt = this.layerLinetype(layer);
      else if (ltu === 'BYBLOCK') lt = ctx.byLinetype;
    }
    const ps = (e as { plotStyle?: string }).plotStyle;
    const flags = override?.flags ?? 0;
    // 빠른 길: 열쇠 = 색 값(Map) + [색 종류 3비트 | 굵기 종류 2비트 | 투명도+2 9비트 | 굵기 값 15비트]
    let inner: Map<number, number> | undefined;
    let k2 = -1;
    const fid = ctx.freeze.length === 0 ? 0 : this.freezeIds.get(ctx.freeze);
    if (
      !ps &&
      flags === 0 &&
      fid !== undefined &&
      Number.isInteger(cv) &&
      Number.isInteger(wv) &&
      wv >= 0 &&
      wv < 32768 &&
      Number.isInteger(alpha) &&
      alpha >= -2 &&
      alpha < 510
    ) {
      k2 = ck + wk * 8 + (alpha + 2) * 32 + wv * 16384;
      const table = fid === 0 ? this.fastStyles : (this.fastStylesFrozen[fid] ??= []);
      let byColor = table[layer];
      if (!byColor) table[layer] = byColor = new Map();
      inner = byColor.get(cv);
      if (!inner) byColor.set(cv, (inner = new Map()));
      const hit = inner.get(k2);
      if (hit !== undefined) return { style: hit, linetype: lt, ltscale: (e.ltscale || 1) * this.ltscale, layer };
    }
    const style = this.styles.intern({
      colorKind: ck,
      color: cv,
      layer,
      freezeLayers: ctx.freeze,
      widthKind: wk,
      width: wv,
      alpha,
      flags,
      plotStyle: ps ? this.plotStyleNames.get(ps) : undefined,
    });
    if (inner) inner.set(k2, style);
    return { style, linetype: lt, ltscale: (e.ltscale || 1) * this.ltscale, layer };
  }

  private styleWithColor(base: Resolved, c: CadColor | null, ctx: Ctx): number {
    if (!c) return base.style;
    const spec = this.styles.specs[base.style]!;
    const col = this.colorSpec(c, base.layer, { ...ctx, byColor: { kind: spec.colorKind, value: spec.color } });
    return this.styles.intern({ ...spec, colorKind: col.kind, color: col.value });
  }

  private backgroundStyle(base: Resolved): number {
    const spec = this.styles.specs[base.style]!;
    return this.styles.intern({ ...spec, colorKind: ColorKind.Background, color: 0 });
  }

  private frames: Partial<Record<FrameKind, number>> = {};
  /** IMAGEFRAME·WIPEOUTFRAME(한 번만 찾는다) */
  private frame(kind: FrameKind): number {
    return (this.frames[kind] ??= frameSetting(this.doc, kind));
  }

  /** 필드가 든 문자(이 앱의 OPENCAD_FIELD 확장 자료, AutoCAD의 확장 사전 ACAD_FIELD) */
  private hasField(e: Entity): boolean {
    if (e.xdata?.some((x) => x.app.toUpperCase() === 'OPENCAD_FIELD')) return true;
    if (!e.xdict) return false;
    const d = this.doc.objects.get(e.xdict);
    return d?.type === 'DICTIONARY' && [...(d as DictionaryObject).entries.keys()].some((k) => k.toUpperCase() === 'ACAD_FIELD');
  }

  /** 필드 회색 배경(FIELDDISPLAY): 문자 범위 뒤에, 화면에만 */
  private fieldBackground(e: Entity, lay: TextLayout, world: Affine, r: Resolved): void {
    if (!this.hasField(e) || !(lay.maxX > lay.minX) || !(lay.maxY > lay.minY)) return;
    const pad = (lay.maxY - lay.minY) * 0.08;
    const [x0, y0, x1, y1] = [lay.minX - pad, lay.minY - pad, lay.maxX + pad, lay.maxY + pad];
    const q = [x0, y0, x1, y0, x1, y1, x0, y1];
    const w: number[] = [];
    for (let i = 0; i < 8; i += 2) w.push(world[0] * q[i]! + world[2] * q[i + 1]! + world[4], world[1] * q[i]! + world[3] * q[i + 1]! + world[5]);
    const spec = this.styles.specs[r.style]!;
    const st = this.styles.intern({ ...spec, colorKind: ColorKind.Rgb, color: 0x808080, alpha: 110, flags: spec.flags | STYLE_FLAG_FIELD | STYLE_FLAG_NO_PLOT });
    this.out.triangle(w[0]!, w[1]!, w[2]!, w[3]!, w[4]!, w[5]!, st);
    this.out.triangle(w[0]!, w[1]!, w[4]!, w[5]!, w[6]!, w[7]!, st);
  }

  /** 화면에는 보이고 출력에서는 빠지는 스타일(IMAGEFRAME·WIPEOUTFRAME 2) */
  private noPlotStyle(style: number): number {
    const spec = this.styles.specs[style]!;
    return this.styles.intern({ ...spec, flags: spec.flags | STYLE_FLAG_NO_PLOT });
  }

  /** 테두리 하나. seen이 거짓이면 숨긴 테두리(고르기 형상에만 넣는다) */
  private border(poly: number[], style: number, seen: boolean): void {
    if (seen) this.out.polyline(poly, true, style);
    else if (this.opt.hiddenFrames) {
      const spec = this.styles.specs[style]!;
      this.out.polyline(poly, true, this.styles.intern({ ...spec, flags: spec.flags | STYLE_FLAG_NO_PLOT | STYLE_FLAG_UNSEEN }));
      this.unseen = true;
    }
  }

  /** 숨긴 테두리를 넣은 적이 있다 */
  unseen = false;

  private patternCache = new Map<string, DashPattern | null>();

  /** 선종류 무늬(축척 1, 선종류마다 한 번). 축척은 그릴 때 곱한다 */
  private pattern(lt: string): DashPattern | null {
    if (lt === 'Continuous') return null;
    const key = lt.toUpperCase();
    if (key === 'CONTINUOUS' || key === 'BYLAYER' || key === 'BYBLOCK' || !key) return null;
    let base = this.patternCache.get(key);
    if (base === undefined) {
      const def: Linetype | undefined = this.doc.linetypes.get(key);
      if (!def || !def.elements.length || !(def.patternLength > 0)) base = null;
      else {
        const texts: NonNullable<DashPattern['texts']> = [];
        let at = 0;
        for (const el of def.elements) {
          // 문자·도형은 제 길이(49) 뒤의 자리에 놓인다 — `A,.5,-.2,["GAS",…,X=-.1],-.25`의 GAS는 DXF에서 -.2 요소에 붙고 자리는 .7 - .1(754차)
          at += Math.abs(el.length);
          if (el.flags & 2 && el.text) {
            const st = el.styleHandle ? this.styleByHandle.get(el.styleHandle) : undefined;
            texts.push({ at, text: el.text, style: st?.name, scale: el.scale, rotation: el.rotation, absolute: (el.flags & 1) !== 0, dx: el.offset.x, dy: el.offset.y });
          } else if (el.flags & 4 && el.shapeNumber) {
            // 도형 요소: 문자 스타일의 글꼴이 도형 파일(예: ltypeshp.shx)
            const st = el.styleHandle ? this.styleByHandle.get(el.styleHandle) : undefined;
            if (st?.font) texts.push({ at, text: '', scale: el.scale, rotation: el.rotation, absolute: (el.flags & 1) !== 0, dx: el.offset.x, dy: el.offset.y, shape: { file: st.font, num: el.shapeNumber } });
          }
        }
        base = { dashes: def.elements.map((e) => e.length), period: def.elements.reduce((a, e) => a + Math.abs(e.length), 0), texts: texts.length ? texts : undefined };
        base.chars = patternChars(base);
      }
      this.patternCache.set(key, base);
    }
    return base;
  }

  // -------------------------------------------------------------------------
  // 내보내기 도우미
  // -------------------------------------------------------------------------

  /** 월드 꺾은선(선종류 적용) */
  private stroke(pts: number[], closed: boolean, r: Resolved, ctx: Ctx, lsScale = 1): void {
    const n = pts.length >> 1;
    if (n === 0) return;
    if (n === 1) {
      this.out.segment(pts[0]!, pts[1]!, pts[0]!, pts[1]!, r.style);
      return;
    }
    const pat = this.pattern(r.linetype);
    if (!pat || this.piecesSpent()) {
      this.out.polyline(pts, closed, r.style);
      return;
    }
    this.out.dashed = true;
    // 틈은 조각을 내지 않으므로 요소를 밟는 일을 따로 센다(dashPolyline)
    const work: DashWork = { n: 0 };
    const before = this.out.effort;
    dashPolyline(
      pts,
      closed,
      pat,
      (x0, y0, x1, y1) => this.out.segment(x0, y0, x1, y1, r.style),
      (x, y, ang, t) => {
        if (t.shape) {
          // 복합 선종류 도형(SHX를 불러왔을 때만)
          const a = t.absolute ? t.rotation : ang + t.rotation;
          const c = Math.cos(ang);
          const s = Math.sin(ang);
          this.emitShape(t.shape.file, t.shape.num, t.scale, 1, 0, a, x + c * t.dx - s * t.dy, y + s * t.dx + c * t.dy, r);
          return;
        }
        // 복합 선종류 문자
        const st = t.style ? this.doc.textStyles.get(tableKey(t.style)) : undefined;
        const lay = this.opt.text.layoutText({
          text: t.text,
          insert: { x: 0, y: 0 },
          height: t.scale,
          rotation: 0,
          widthFactor: st?.widthFactor ?? 1,
          oblique: 0,
          generation: 0,
          halign: 0,
          valign: 0,
          style: st,
        });
        const a = t.absolute ? t.rotation : ang + t.rotation;
        const c = Math.cos(ang);
        const s = Math.sin(ang);
        const px = x + c * t.dx - s * t.dy;
        const py = y + s * t.dx + c * t.dy;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        this.emitText(lay, [ca, sa, -sa, ca, px, py], r, ctx);
      },
      work,
      r.ltscale * lsScale * planarScale(ctx.m),
    );
    this.settleIdle(work.n, before);
    if (work.limited) this.warnInc('linetype.dash_limited');
  }

  /** 프록시 그림(ODA 명세 29장)으로 그리기. 그린 것이 있으면 true */
  private proxy(e: UnknownEntity, ctx: Ctx): boolean {
    const dec = decoderFor(codepageToEncoding(this.doc.codepage || 'ANSI_1252'));
    this.prepWork += e.graphics!.length >> 8;
    const parsed = parseProxyGraphics(e.graphics!, (b) => dec.decode(b));
    if (!parsed.prims.some((p) => p.k !== 'color' && p.k !== 'rgb' && p.k !== 'lineweight' && p.k !== 'fill')) return false;
    const base = this.resolve(e, ctx);
    let r = base;
    const stack: Mat[] = [ctx.m];
    const top = () => stack[stack.length - 1]!;
    const tol = this.localTol(ctx.m);
    // 평면 법선 n의 두 축
    const axes = (n: [number, number, number]) => {
      const o = ocsMatrix({ x: n[0], y: n[1], z: n[2] });
      const u = o ? { x: o[0]!, y: o[4]!, z: o[8]! } : { x: 1, y: 0, z: 0 };
      const v = o ? { x: o[1]!, y: o[5]!, z: o[9]! } : { x: 0, y: 1, z: 0 };
      return { u, v };
    };
    const ring = (c: [number, number, number], r0: number, u: Vec3, v: Vec3, a0: number, sweep: number): number[] => {
      const n = Math.max(8, Math.min(720, Math.ceil(Math.abs(sweep) / (2 * Math.acos(Math.max(-1, 1 - tol / Math.max(r0, 1e-12)))))));
      const out: number[] = [];
      for (let i = 0; i <= n; i++) {
        const a = a0 + (sweep * i) / n;
        const ca = Math.cos(a) * r0;
        const sa = Math.sin(a) * r0;
        const q = applyXY(top(), c[0] + ca * u.x + sa * v.x, c[1] + ca * u.y + sa * v.y, c[2] + ca * u.z + sa * v.z);
        out.push(q.x, q.y);
      }
      return out;
    };
    let drew = false;
    for (const p of parsed.prims) {
      switch (p.k) {
        case 'poly': {
          const pts: number[] = [];
          for (let i = 0; i + 2 < p.pts.length; i += 3) {
            const q = applyXY(top(), p.pts[i]!, p.pts[i + 1]!, p.pts[i + 2]!);
            pts.push(q.x, q.y);
          }
          // 521차: 채운 다각형·셸 면은 테두리 없이 삼각분할만 내서, 점 값이 유한하지 않으면(바이트의 NaN·무한 날값) 삼각분할이 그 점을
          // 말없이 버려 경고 없이 사라지거나 반쪽만 그려졌다. 채우지 않는 다각형처럼(497차) 선으로 넘겨 표시 목록이 유한하지 않은 변을
          // 버리고 객체 마감(dropIfBeyond)이 프록시째 빼며 entity.failed로 세게 한다
          if (p.fill && pts.length >= 6 && this.fill && pts.every(Number.isFinite)) this.out.triangles(triangulateLoops([pts]), r.style);
          else this.stroke(pts, p.closed || (p.fill && pts.length >= 6), r, ctx);
          drew = true;
          break;
        }
        case 'circle': {
          const { u, v } = axes(p.n);
          this.stroke(ring(p.c, p.r, u, v, 0, Math.PI * 2), true, r, ctx);
          drew = true;
          break;
        }
        case 'arc': {
          const { u, v } = axes(p.n);
          // 시작 방향을 평면 축으로 나타낸 각도
          const a0 = Math.atan2(p.start[0] * v.x + p.start[1] * v.y + p.start[2] * v.z, p.start[0] * u.x + p.start[1] * u.y + p.start[2] * u.z);
          this.stroke(ring(p.c, p.r, u, v, a0, p.sweep), false, r, ctx);
          drew = true;
          break;
        }
        case 'arc3':
        case 'circle3': {
          const [a, b, c] = p.p as [[number, number, number], [number, number, number], [number, number, number]];
          const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
          if (Math.abs(d) < 1e-15) break;
          const a2 = a[0] ** 2 + a[1] ** 2;
          const b2 = b[0] ** 2 + b[1] ** 2;
          const c2 = c[0] ** 2 + c[1] ** 2;
          const cx = (a2 * (b[1] - c[1]) + b2 * (c[1] - a[1]) + c2 * (a[1] - b[1])) / d;
          const cy = (a2 * (c[0] - b[0]) + b2 * (a[0] - c[0]) + c2 * (b[0] - a[0])) / d;
          const rr = Math.hypot(a[0] - cx, a[1] - cy);
          const u = { x: 1, y: 0, z: 0 };
          const v = { x: 0, y: 1, z: 0 };
          if (p.k === 'circle3') this.stroke(ring([cx, cy, a[2]], rr, u, v, 0, Math.PI * 2), true, r, ctx);
          else {
            const t0 = Math.atan2(a[1] - cy, a[0] - cx);
            const tm = Math.atan2(b[1] - cy, b[0] - cx);
            const t1 = Math.atan2(c[1] - cy, c[0] - cx);
            let sw = ccwSweep(t0, t1);
            if (ccwSweep(t0, tm) > sw) sw = sw - Math.PI * 2;
            this.stroke(ring([cx, cy, a[2]], rr, u, v, t0, sw), false, r, ctx);
          }
          drew = true;
          break;
        }
        case 'text': {
          const st = this.doc.textStyles.get('STANDARD');
          const lay = this.opt.text.layoutText({ text: p.text, insert: { x: 0, y: 0 }, height: p.height, rotation: 0, widthFactor: p.width || 1, oblique: p.oblique, generation: 0, halign: 0, valign: 0, style: st });
          const o = applyXY(top(), p.at[0], p.at[1], p.at[2]);
          const dx = applyDir(top(), p.dir[0], p.dir[1], p.dir[2]);
          const l = Math.hypot(dx.x, dx.y) || 1;
          const ux = dx.x / l;
          const uy = dx.y / l;
          this.emitText(lay, [ux, uy, -uy, ux, o.x, o.y], r, ctx);
          drew = true;
          break;
        }
        case 'xline': {
          const a = applyXY(top(), p.a[0], p.a[1], p.a[2]);
          const b = applyXY(top(), p.b[0], p.b[1], p.b[2]);
          // 방향의 길이는 1로(767차 — 전에는 두 점의 거리 그대로라 화면 범위로 자르는 셈이 어긋나, 첫 점에서 멀면 그려지지 않았다)
          const l = Math.hypot(b.x - a.x, b.y - a.y);
          if (l > 0) this.out.xline(a.x, a.y, (b.x - a.x) / l, (b.y - a.y) / l, p.ray, r.style);
          drew = true;
          break;
        }
        case 'color':
          r = { ...base, style: this.styleWithColor(base, { aci: p.aci }, ctx) };
          break;
        case 'rgb':
          r = { ...base, style: this.styleWithColor(base, { aci: 7, rgb: p.rgb }, ctx) };
          break;
        case 'push': {
          const q = p.m;
          stack.push(multiply(top(), mat(q[0]!, q[1]!, q[2]!, q[3]!, q[4]!, q[5]!, q[6]!, q[7]!, q[8]!, q[9]!, q[10]!, q[11]!)));
          break;
        }
        case 'pop':
          if (stack.length > 1) stack.pop();
          break;
        default:
          break;
      }
    }
    return drew;
  }

  private shapeCache = new Map<string, number[][] | null>();

  /** 불러온 SHX 도형 파일에서 번호(또는 이름)로 도형 찾기 */
  private findShape(file: string | undefined, num: number | undefined, name: string | undefined): { font: ShxFont; num: number } | null {
    const lib = this.opt.text.shx;
    if (!lib?.size) return null;
    const fonts: ShxFont[] = [];
    const f0 = file ? lib.get(file) : undefined;
    if (f0) fonts.push(f0);
    else for (const n of lib.names()) fonts.push(lib.get(n)!);
    for (const f of fonts) {
      if (num && f.defs.has(num)) return { font: f, num };
      if (name) for (const [n, nm] of f.names) if (nm.toUpperCase() === name.toUpperCase()) return { font: f, num: n };
    }
    return null;
  }

  /** SHX 도형을 그린다(도형 단위 × k, 폭 비율·기울기·회전, 위치) */
  private emitShape(file: string, num: number, k: number, widthFactor: number, oblique: number, angle: number, x: number, y: number, r: Resolved, extra = 1): void {
    const lib = this.opt.text.shx;
    const font = lib?.get(file);
    if (!font) return;
    const key = `${font.name}|${num}`;
    let strokes = this.shapeCache.get(key);
    if (strokes === undefined) {
      strokes = new ShxRunner(font).run(num)?.strokes ?? null;
      this.shapeCache.set(key, strokes);
    }
    if (!strokes) return;
    const s = k * extra;
    const c = Math.cos(angle);
    const sn = Math.sin(angle);
    const t = Math.tan(oblique);
    for (const st of strokes) {
      const out = new Array<number>(st.length);
      for (let i = 0; i < st.length; i += 2) {
        const lx = (st[i]! + st[i + 1]! * t) * widthFactor * s;
        const ly = st[i + 1]! * s;
        out[i] = x + c * lx - sn * ly;
        out[i + 1] = y + sn * lx + c * ly;
      }
      if (out.length === 2) this.out.segment(out[0]!, out[1]!, out[0]!, out[1]!, r.style);
      else this.out.polyline(out, false, r.style);
    }
  }

  /** 로컬 2D 점들을 행렬로 옮긴다 */
  private xf(m: Mat, pts: number[], z = 0): number[] {
    const out = new Array<number>(pts.length);
    for (let i = 0; i < pts.length; i += 2) {
      const x = pts[i]!;
      const y = pts[i + 1]!;
      out[i] = m[0]! * x + m[1]! * y + m[2]! * z + m[3]!;
      out[i + 1] = m[4]! * x + m[5]! * y + m[6]! * z + m[7]!;
    }
    return out;
  }

  private xf3(m: Mat, pts3: number[]): number[] {
    const out: number[] = [];
    for (let i = 0; i + 2 < pts3.length; i += 3) {
      const x = pts3[i]!;
      const y = pts3[i + 1]!;
      const z = pts3[i + 2]!;
      out.push(m[0]! * x + m[1]! * y + m[2]! * z + m[3]!, m[4]! * x + m[5]! * y + m[6]! * z + m[7]!);
    }
    return out;
  }

  /** 객체 OCS를 붙인 행렬 */
  private ocsM(ctx: Ctx, ext: Vec3 | undefined): Mat {
    if (ctx.dimBlock) return ctx.m;
    return withOcs(ctx.m, ext);
  }

  private localTol(m: Mat): number {
    return this.tol / maxStretch(m);
  }

  /** 월드 네모를 m의 좌표계에서 감싸는 네모 [x0, y0, x1, y1]. 되돌릴 수 없으면 null */
  private localBox(m: Mat, b: readonly [number, number, number, number]): [number, number, number, number] | null {
    const inv = invert2d(m);
    if (!inv) return null;
    const xs: number[] = [];
    const ys: number[] = [];
    for (const x of [b[0], b[2]])
      for (const y of [b[1], b[3]]) {
        xs.push(inv[0] * x + inv[2] * y + inv[4]);
        ys.push(inv[1] * x + inv[3] * y + inv[5]);
      }
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  }

  /** 확대해 보는 네모(opt.focus)를 m의 좌표계로. 네모가 없거나 기운 평면이면(z가 평면 자리를 바꿈) undefined */
  private focusIn(m: Mat): CurveFocus | undefined {
    const b = this.opt.focus && !m[2] && !m[6] ? this.localBox(m, this.opt.focus) : null;
    return b ? { minX: b[0], minY: b[1], maxX: b[2], maxY: b[3], tol: this.localTol(m) } : undefined;
  }

  private emitText(lay: TextLayout, world: Affine, r: Resolved, ctx: Ctx): void {
    // 빠른 문자(QTEXTMODE 1): 치수·지시선·공차 등의 문자도 줄마다 테두리 사각형
    if (this.qtext) return this.qtextBoxes(lay, world, r);
    for (const g of lay.glyphs) {
      const m = affMul(world, g.m);
      const style = g.color ? this.styleWithColor(r, g.color, ctx) : r.style;
      const geom = g.geom;
      const bbox = [geom.minX, geom.minY, geom.maxX, geom.maxY] as const;
      if (geom.segs) {
        if (geom.segs.length) this.out.glyph(geom, 1, geom.segs, m, bbox, style);
      } else if (geom.tris && geom.tris.length) {
        // 채우기를 끄면(FILLMODE 0·TEXTFILL 0) 윤곽 글꼴은 윤곽선만
        if ((!this.fill || !this.textFill) && geom.contours?.length) {
          let segs = this.glyphOutlines.get(geom);
          if (!segs) this.glyphOutlines.set(geom, (segs = contourSegments(geom.contours)));
          if (segs.length) this.out.glyph(segs, 1, segs, m, bbox, style);
        } else this.out.glyph(geom, 0, geom.tris, m, bbox, style);
      }
    }
    for (const l of lay.lines) {
      const style = l.color ? this.styleWithColor(r, l.color, ctx) : r.style;
      this.out.segment(
        world[0] * l.x0 + world[2] * l.y0 + world[4],
        world[1] * l.x0 + world[3] * l.y0 + world[5],
        world[0] * l.x1 + world[2] * l.y1 + world[4],
        world[1] * l.x1 + world[3] * l.y1 + world[5],
        style,
      );
    }
  }

  /** 빠른 문자(QTEXTMODE 1): 줄마다 글자 범위의 테두리 사각형 */
  private qtextBoxes(lay: TextLayout, world: Affine, r: Resolved): void {
    const boxes: { minX: number; minY: number; maxX: number; maxY: number; base: number }[] = [];
    let hMin = Infinity;
    for (const g of lay.glyphs) {
      const m = g.m;
      const gm = g.geom;
      const ys = [gm.minY, gm.maxY];
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const x of [gm.minX, gm.maxX])
        for (const y of ys) {
          const px = m[0] * x + m[2] * y + m[4];
          const py = m[1] * x + m[3] * y + m[5];
          minX = Math.min(minX, px);
          maxX = Math.max(maxX, px);
          minY = Math.min(minY, py);
          maxY = Math.max(maxY, py);
        }
      const h = Math.hypot(m[2], m[3]);
      if (h > 0) hMin = Math.min(hMin, h);
      boxes.push({ minX, minY, maxX, maxY, base: m[5] });
    }
    let lines = textLineBoxes(boxes, Number.isFinite(hMin) ? hMin * 0.5 : 0);
    if (!lines.length && lay.maxX > lay.minX && lay.maxY > lay.minY) lines = [{ minX: lay.minX, minY: lay.minY, maxX: lay.maxX, maxY: lay.maxY }];
    for (const b of lines) {
      if (!(b.maxX > b.minX) && !(b.maxY > b.minY)) continue;
      const q = [b.minX, b.minY, b.maxX, b.minY, b.maxX, b.maxY, b.minX, b.maxY];
      const w: number[] = [];
      for (let i = 0; i < 8; i += 2) w.push(world[0] * q[i]! + world[2] * q[i + 1]! + world[4], world[1] * q[i]! + world[3] * q[i + 1]! + world[5]);
      this.out.polyline(w, true, r.style);
    }
  }

  /** 3×4 행렬 + 평면 Z → 2D 아핀(평면도) */
  private planar(m: Mat, z = 0): Affine {
    return [m[0]!, m[4]!, m[1]!, m[5]!, m[2]! * z + m[3]!, m[6]! * z + m[7]!];
  }

  // -------------------------------------------------------------------------
  // 공간 만들기
  // -------------------------------------------------------------------------

  /** 블록의 그리기 순서(SORTENTSTABLE) */
  private ordered(b: BlockDef): Entity[] {
    const key = b.name.toUpperCase();
    const cached = this.sortCache.get(key);
    if (cached) return cached;
    let list = b.entities;
    const rec = this.doc.blockRecords.get(key);
    const xdict = rec?.xdict;
    if (xdict) {
      const d = this.doc.objects.get(xdict) as DictionaryObject | undefined;
      const h = d?.entries?.get('ACAD_SORTENTS');
      const st = h ? (this.doc.objects.get(h) as SortEntsTableObject | undefined) : undefined;
      if (st && st.type === 'SORTENTSTABLE' && st.entries.length) {
        const map = new Map(st.entries.map((x) => [x.entity, x.sort]));
        const keyed = list.map((e, i) => {
          const sk = map.get(e.handle) ?? e.handle;
          let v = 0n;
          try {
            v = BigInt('0x' + (sk || '0'));
          } catch {
            v = BigInt(i);
          }
          return { e, v, i };
        });
        keyed.sort((a, b) => (a.v < b.v ? -1 : a.v > b.v ? 1 : a.i - b.i));
        list = keyed.map((k) => k.e);
      }
    }
    this.sortCache.set(key, list);
    return list;
  }

  /** 공간의 곡선 정밀도(도면 범위 대각선 × 2e-5, 또는 주어진 값)와 주석 · 선종류 축척을 정한다 */
  prepare(blockName: string): void {
    const diag = spaceExtentSize(this.doc, blockName);
    this.extentSize = diag;
    this.tol = this.opt.tolerance || diag * 2e-5;
    if (this.opt.ltFactor === undefined) this.ltscale = this.globalLt * (tableKey(blockName) === '*MODEL_SPACE' ? modelLtFactor(this.doc) : 1);
    try {
      this.anno = annoDisplayFor(this.doc, blockName, this.opt);
    } catch {
      this.anno = null;
    }
  }

  /** 화면의 꺾은선이 곡선에서 벗어날 수 있는 거리(prepare가 정한 값) */
  get curveTol(): number {
    return this.tol;
  }

  /** 블록 정의가 바뀌었다(752차 — 고르기는 만드는 이를 이어 쓴다): 적어 둔 블록 안 그리기 차례와 블록 레코드의 짝을 새로 */
  blocksEdited(): void {
    this.sortCache.clear();
    for (const b of this.doc.blocks.values()) if (b.recordHandle) this.blockByRecord.set(b.recordHandle, b);
  }

  /** 주석 축척 표현 선택기(prepare가 정한다) */
  private anno: AnnoDisplay | null = null;

  /** 블록 정의(주석 표현이 쓰는 가상 블록 포함) */
  private blockNamed(name: string): BlockDef | undefined {
    const k = tableKey(name);
    return this.anno?.blocks.get(k) ?? this.doc.blocks.get(k) ?? this.genBlocks.get(k);
  }

  build(blockName: string): SpaceScene {
    this.run(blockName, null);
    const stats = { blockWork: this.blockWork, pieces: this.out.drawn, peakBytes: this.out.peakBytes };
    const list = this.out.finish(this.opt.packBoxes);
    if (this.out.glyphsDropped) this.warnInc('entity.memory_dropped');
    // 최상위 객체 밖에서 센 그리기 알림(있으면)도 그대로 알린다
    this.flushDrawNotes();
    const warnings = [...this.warn.entries()].map(([code, count]) => ({ code, count }));
    return { stats, list, styles: this.styles, layers: this.layers, layerIndex: this.layerIndex, warnings, annotative: this.anno?.annotative ?? 0 };
  }

  /**
   * 미리 보기(점진 빌드의 첫 화면): only가 고른 최상위 객체만 그려 조각 하나로 돌려준다. 깊이(그리기 순서)는 전체를 그릴 때와 같다.
   */
  buildPreview(blockName: string, only: (index: number, e: Entity) => boolean, view: PartialView): PartialScene {
    this.run(blockName, only);
    return { list: this.out.snapshot(view.origin[0], view.origin[1], view), styles: this.styles.specs.slice(), layers: this.layers };
  }

  /** 세부 장면(757차): only가 고른 최상위 객체만, 기본 장면과 같은 순서(DRAWORDER) · 투명도로 */
  buildRegion(blockName: string, only: (index: number, e: Entity) => boolean): DisplayList {
    this.run(blockName, only);
    return this.out.finish();
  }

  /** 최상위 객체를 차례로 그린다(only가 있으면 고른 것만, 깊이는 전체 순서로) */
  private run(blockName: string, only: ((index: number, e: Entity) => boolean) | null): void {
    this.out = new DisplayListBuilder((s) => this.styles.isTransparent(s, this.layers), false, this.opt.focus);
    this.resetLimits();
    const block = this.doc.blocks.get(tableKey(blockName));
    const hidden = this.opt.hidden;
    // 배치의 전체 용지 뷰포트는 그리지 않는다(`isPaperView` — 「모두」 꼴 고르기 범위 `DocState.allRange`와 한 곳, 699차)
    const ents = block ? this.ordered(block).filter((e) => !isPaperView(e) && !hidden?.has(e.handle)) : [];
    this.prepare(blockName);
    const N = ents.length;
    // 최상위 객체의 문맥은 깊이(z0·z1)만 다르다. 행렬·배열·객체는 함께 쓴다(그리기 코드는 문맥을 고치지 않고 새로 만든다).
    const top: Ctx = {
      m: identity(),
      layer: null,
      ...this.topBy,
      freeze: [],
      depth: 0,
      chain: [blockName.toUpperCase()],
      dimBlock: false,
      inBlock: false,
      z0: 0,
      z1: 0,
    };
    const progress = this.opt.onProgress;
    const step = progress ? Math.max(1, Math.floor(N / 50)) : 0;
    const partial = only ? undefined : this.opt.onPartial;
    const pv: PartialView = this.opt.partialView ?? { origin: [0, 0] };
    const gap = this.opt.partialInterval;
    let nextPartial = partial ? performance.now() + (gap ?? 250) : 0;
    for (let i = 0; i < N; i++) {
      const e = ents[i]!;
      if (step && i % step === 0) progress!(i / N);
      if (only && !only(i, e)) continue;
      const z1 = 1 - (i + 1) / (N + 2);
      const z0 = 1 - (i + 2) / (N + 2);
      const ctx: Ctx = { ...top, z0, z1 };
      this.out.setDepth(z1);
      try {
        this.entity(e, ctx);
      } catch (err) {
        this.warnInc('entity.failed');
        void err;
      }
      this.closeEntity(e.handle);
      if (partial && (i & 255) === 255 && performance.now() >= nextPartial) {
        this.sendPartial(partial, pv);
        nextPartial = performance.now() + (gap ?? 1000);
      }
    }
    if (partial) this.sendPartial(partial, pv);
  }

  /**
   * 지정한 객체들만 그린다(선택 강조·객체 고르기용). 객체는 그 공간의 최상위 객체여야 한다.
   */
  buildEntities(list: readonly Entity[]): DisplayList {
    // 객체 몇 개(고르기 형상은 하나씩)는 작게 시작하는 표시 목록으로
    this.out = new DisplayListBuilder(() => false, list.length <= 64);
    this.resetLimits();
    for (const e of list) {
      const ctx: Ctx = {
        m: identity(),
        layer: null,
        ...this.topBy,
        freeze: [],
        depth: 0,
        chain: [],
        dimBlock: false,
        inBlock: false,
        z0: 0,
        z1: 0.5,
      };
      this.out.setDepth(0.5);
      try {
        this.entity(e, ctx);
      } catch {
        /* 그리지 못한 객체는 건너뛴다 */
      }
      this.closeEntity(e.handle);
    }
    return this.out.finish();
  }

  /** 최상위 객체 하나를 마감한다. 메모리가 모자라면 이 객체만 빠지고 다음 객체로 간다 */
  private closeEntity(handle: string): void {
    // 494차: 나올 수 없는 좌표·크기(±1E300 꼴 — 블록 참조 칸과 같은 상한)의 객체는 넣지 않고 경고한다 — 넣으면 범위·화면 좌표가 망가진다
    // 532차: 빼는 객체에는 그리는 동안 센 그리기 알림(「…로 그렸습니다」)을 붙이지 않는다
    if (this.out.dropIfBeyond(PLACEMENT_MAX)) {
      this.warnInc('entity.failed');
      this.drawNote.clear();
      return;
    }
    if (!this.out.endEntity(handle)) this.warnInc('entity.memory_dropped');
    this.flushDrawNotes();
  }

  /** 미리 보기 조각을 보낸다. 메모리가 모자라면 이번 조각만 건너뛴다(최종 표시 목록은 그대로다) */
  private sendPartial(partial: (p: PartialScene) => void, pv: PartialView): void {
    let list: DisplayList;
    try {
      list = this.out.snapshot(pv.origin[0], pv.origin[1], pv);
    } catch (err) {
      if (err instanceof RangeError) return;
      throw err;
    }
    partial({ list, styles: this.styles.specs.slice(), layers: this.layers });
  }

  /** 블록 안 객체들(그리기 순서 깊이를 나눠 준다) */
  private children(list: readonly Entity[], ctx: Ctx): void {
    // 바깥 객체가 쌓은 준비 일을 객체마다 0으로 시작하기 전에 정산한다(화살촉 블록을 넣는 지시선 등). 최상위 객체는 세지 않는다
    if (ctx.depth > 1) this.settleWork(this.entityBase);
    else this.prepWork = 0;
    const n = list.length;
    const span = ctx.z1 - ctx.z0;
    // 문맥 객체 하나를 객체마다 깊이만 바꿔 쓴다(그리기 코드는 문맥을 고치거나 남기지 않는다)
    const c: Ctx = { ...ctx };
    for (let i = 0; i < n; i++) {
      this.blockVisits++;
      if (this.blockStop) break;
      const z1 = ctx.z1 - (span * i) / (n + 1);
      const z0 = ctx.z1 - (span * (i + 1)) / (n + 1);
      this.out.setDepth(z1);
      const e = list[i]!;
      const before = this.out.effort;
      this.entityBase = before;
      this.prepWork = 0;
      c.z0 = z0;
      c.z1 = z1;
      try {
        this.entity(e, c);
      } catch {
        this.warnInc('entity.failed');
      }
      this.settleWork(before);
      if (this.blockStop) break;
    }
    this.out.setDepth(ctx.z1);
  }

  private entity(e: Entity, ctx: Ctx): void {
    if (e.invisible) return;
    // 주석 객체(공간의 최상위 객체): 그 공간·뷰포트의 주석 축척 표현, 지원하지 않으면 ANNOALLVISIBLE대로
    if (this.anno && ctx.depth === 0) {
      const v = this.anno.view(e);
      if (!v) return;
      e = v;
    }
    switch (e.type) {
      case 'LINE': {
        const r = this.resolve(e, ctx);
        const m = ctx.m;
        const a = applyXY(m, e.start.x, e.start.y, e.start.z);
        const b = applyXY(m, e.end.x, e.end.y, e.end.z);
        this.stroke([a.x, a.y, b.x, b.y], false, r, ctx);
        return;
      }
      case 'POINT':
        return this.point(e.position, e.extrusion, e, ctx);
      case 'CIRCLE': {
        // 522차: 반지름이 0·음수(규격 밖)면 arcPoints(cx + r·cos)·arcSegments(r ≤ 0이면 1)가 원은 점 하나로, 호는 중심 건너편
        // (반 바퀴 돌린 자리)의 곧은 현 하나로 경고 없이 그렸다. 나올 수 없는 크기라 그리지 않고 다른 객체처럼(496차) entity.failed로 센다
        if (!(e.radius > 0)) {
          this.warnInc('entity.failed');
          return;
        }
        const r = this.resolve(e, ctx);
        const m = this.ocsM(ctx, e.extrusion);
        const pts = arcPoints(e.center.x, e.center.y, e.radius, 0, TAU, this.localTol(m), [], true, this.focusIn(m));
        pts.length -= 2;
        this.stroke(this.xf(m, pts, e.center.z), true, r, ctx);
        return;
      }
      case 'ARC': {
        // 522차: 원과 같다(반지름 0·음수면 중심 건너편의 곧은 현 하나)
        if (!(e.radius > 0)) {
          this.warnInc('entity.failed');
          return;
        }
        const r = this.resolve(e, ctx);
        const m = this.ocsM(ctx, e.extrusion);
        const sweep = ccwSweep(e.startAngle, e.endAngle);
        const pts = arcPoints(e.center.x, e.center.y, e.radius, e.startAngle, sweep, this.localTol(m), [], true, this.focusIn(m));
        this.stroke(this.xf(m, pts, e.center.z), false, r, ctx);
        return;
      }
      case 'ELLIPSE': {
        // 522차: 축비가 0·음수이거나 주축 길이가 0이면(규격 밖 — 쓰기 wconvert.ts `invalid()`와 같은 판정) 조각 타원을 단축 건너편에,
        // 축비 0은 곧은 선으로, 주축 0은 점으로 경고 없이 그렸다. 그리지 않고 entity.failed로 센다(축비 1 초과는 쓰기가 축을 바꾸는 값이라 그대로)
        if (!(e.ratio > 0) || Math.hypot(e.majorAxis.x, e.majorAxis.y, e.majorAxis.z) < 1e-12) {
          this.warnInc('entity.failed');
          return;
        }
        const r = this.resolve(e, ctx);
        const n = e.extrusion ?? { x: 0, y: 0, z: 1 };
        const M = e.majorAxis;
        // 단축 = 법선 × 장축 × 비율
        const minor = { x: (n.y * M.z - n.z * M.y) * e.ratio, y: (n.z * M.x - n.x * M.z) * e.ratio, z: (n.x * M.y - n.y * M.x) * e.ratio };
        const full = Math.abs(e.endParam - e.startParam - TAU) < 1e-9 || Math.abs(e.endParam - e.startParam) < 1e-12;
        const sweep = full ? TAU : ccwSweep(e.startParam, e.endParam);
        const len = Math.hypot(M.x, M.y, M.z);
        const nSeg = Math.max(8, Math.min(1024, Math.ceil(sweep / (2 * Math.acos(Math.max(-1, 1 - this.localTol(ctx.m) / Math.max(len, 1e-12)))))));
        const pts3: number[] = [];
        const at = (t: number): [number, number, number] => {
          const c = Math.cos(t);
          const s = Math.sin(t);
          return [e.center.x + M.x * c + minor.x * s, e.center.y + M.y * c + minor.y * s, e.center.z + M.z * c + minor.z * s];
        };
        const focus = this.focusIn(ctx.m);
        for (let i = 0; i <= nSeg; i++) {
          const t = e.startParam + (sweep * i) / nSeg;
          if (focus && i) focusPoints(focus, at, e.startParam + (sweep * (i - 1)) / nSeg, t, (q) => pts3.push(...q));
          pts3.push(...at(t));
        }
        if (full) pts3.length -= 3;
        this.stroke(this.xf3(ctx.m, pts3), full, r, ctx);
        return;
      }
      case 'LWPOLYLINE':
        return this.lwpolyline(e, ctx);
      case 'POLYLINE':
        return this.polyline(e, ctx);
      case 'SPLINE':
        return this.spline(e, ctx);
      case 'XLINE':
      case 'RAY': {
        const r = this.resolve(e, ctx);
        const b = applyXY(ctx.m, e.base.x, e.base.y, e.base.z);
        const d = applyDir(ctx.m, e.direction.x, e.direction.y, e.direction.z);
        const l = Math.hypot(d.x, d.y);
        if (l < 1e-12) return;
        this.out.xline(b.x, b.y, d.x / l, d.y / l, e.type === 'RAY', r.style);
        return;
      }
      case 'TEXT':
      case 'ATTRIB':
      case 'ATTDEF':
        return this.text(e as TextEntity, ctx);
      case 'MTEXT':
        return this.mtext(e, ctx);
      case 'INSERT':
        return this.insert(e, ctx);
      case 'DIMENSION':
        return this.dimension(e, ctx);
      case 'LEADER':
        return this.leader(e, ctx);
      case 'MULTILEADER':
        return this.mleader(e, ctx);
      case 'HATCH':
      case 'MPOLYGON':
        return this.hatch(e, ctx);
      case 'SOLID':
      case 'TRACE': {
        const r = this.resolve(e, ctx);
        const m = this.ocsM(ctx, e.extrusion);
        const [p0, p1, p2, p3] = e.points;
        const q = this.xf(m, [p0.x, p0.y, p1.x, p1.y, p2.x, p2.y, p3.x, p3.y], p0.z);
        if (this.fill) {
          this.out.triangle(q[0]!, q[1]!, q[2]!, q[3]!, q[4]!, q[5]!, r.style);
          this.out.triangle(q[2]!, q[3]!, q[6]!, q[7]!, q[4]!, q[5]!, r.style);
        } else {
          this.out.polyline([q[0]!, q[1]!, q[2]!, q[3]!, q[6]!, q[7]!, q[4]!, q[5]!], true, r.style);
        }
        return;
      }
      case '3DFACE': {
        const r = this.resolve(e, ctx);
        const q = this.xf3(ctx.m, e.points.flatMap((p) => [p.x, p.y, p.z]));
        for (let i = 0; i < 4; i++) {
          if (e.invisibleEdges & (1 << i)) continue;
          const j = (i + 1) % 4;
          this.out.segment(q[i * 2]!, q[i * 2 + 1]!, q[j * 2]!, q[j * 2 + 1]!, r.style);
        }
        return;
      }
      case 'WIPEOUT':
      case 'IMAGE':
        return this.image(e, ctx);
      case 'VIEWPORT': {
        // 배치의 뷰포트 테두리. 496차: 나올 수 없는 틀·보기 값이면 틀도 그리지 않고 경고한다(화면 길 layoutViewports도 같은 판정으로 뺀다)
        if (!viewportOk(e)) {
          this.warnInc('entity.failed');
          return;
        }
        const r = this.resolve(e, ctx);
        const c = e.center;
        const w = e.width / 2;
        const h = e.height / 2;
        if (e.clipBoundary && this.doc.entityIndex.has(e.clipBoundary)) return;
        const q = this.xf(ctx.m, [c.x - w, c.y - h, c.x + w, c.y - h, c.x + w, c.y + h, c.x - w, c.y + h]);
        this.out.polyline(q, true, r.style);
        return;
      }
      case 'MLINE':
        return this.mline(e, ctx);
      case 'ARCALIGNEDTEXT':
        // 원호 정렬 문자: 고치지 않은 원본은 프록시 그림, 아니면 글자 TEXT·밑줄 호로 펼쳐 그린다
        if (arcTextUseProxy(e) && this.proxy(e as unknown as UnknownEntity, ctx)) return;
        for (const p of arcTextDrawParts(e)) this.entity(p, ctx);
        return;
      case 'TOLERANCE': {
        const r = this.resolve(e, ctx);
        // 글자 하나를 칸마다 배치하고 공백은 조각을 내지 않는다
        this.prepWork += e.text.length;
        // 694차: 공차는 지시선 하위 스타일($7)이 있으면 그 값(edit/dim/vars.ts `childStyleSuffix` — 분해·대칭과 같은 고르기),
        // DSTYLE 재지정(읽을 때 푼 overrides)도 치수와 같은 재지정 풀기 한 곳(`rawDimVars`)으로
        const dv = this.dimVars(e.dimStyle, e.overrides, { subtype: 'TOLERANCE' });
        const sc = num(dv.DIMSCALE, 1) || 1;
        const h = num(dv.DIMTXT, 2.5) * sc;
        const gap = num(dv.DIMGAP, 0.625) * sc;
        const style = this.doc.textStyles.get(tableKey(String(dv.DIMTXSTY || 'Standard')));
        const lay = (t: string) => this.opt.text.layoutMText({ text: t, height: h, width: 0, attachment: 4, lineSpacingStyle: 1, lineSpacingFactor: 1, style });
        // 프레임·칸막이·GDT 기호는 선으로(gdt.shx 없이), 값·데이텀 문자는 칸 안에 왼쪽 가운데 기준으로
        const tl = toleranceLayout(e.text, h, gap, (t) => {
          const l = lay(t);
          const w = l.maxX - l.minX;
          return Number.isFinite(w) ? w : t.length * h * 0.7;
        });
        const ang = Math.atan2(e.direction.y, e.direction.x);
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const world = affMul(this.planar(this.ocsM(ctx, e.extrusion), e.insert.z), [ca, sa, -sa, ca, e.insert.x, e.insert.y]);
        for (const s of tl.strokes) {
          const q: number[] = [];
          for (const p of s.pts) q.push(world[0] * p.x + world[2] * p.y + world[4], world[1] * p.x + world[3] * p.y + world[5]);
          this.out.polyline(q, !!s.closed, r.style);
        }
        for (const t of tl.texts) this.emitText(lay(t.text), affMul(world, [1, 0, 0, 1, t.x, t.y]), r, ctx);
        return;
      }
      case 'ACAD_TABLE': {
        let b = this.doc.blocks.get(tableKey(e.block));
        // 732차: 그림 블록이 없거나(이름 없음·없는 블록) 비어 있는 표는 셀 자료로 표 만들기와 같은 그림을 지어 그린다(쓰기도 같은 그림으로 블록을 짓는다 —
        // io/dimblock.ts). 전에는 그리지 않아 셀 자료가 있어도 화면에 없었다. 지을 수 없으면(행·열 없음) 전처럼 그리지 않는다
        if (!b?.entities.length) {
          let entities: Entity[] | null = null;
          try {
            entities = tablePicture(e, this.doc);
          } catch {
            entities = null;
          }
          if (!entities?.length) return;
          b = { name: `*TABLEGEN${e.handle}`, handle: '', recordHandle: '', basePoint: { x: 0, y: 0, z: 0 }, flags: 1, entities };
          // 733차: 치수(dimension.generated)처럼 다시 만들어 그렸다고 알린다(전에는 알림이 없었다 — 저장하면 이 그림으로 블록을 짓는다, io/dimblock.ts)
          this.warnInc('table.generated');
        }
        const ang = Math.atan2(e.direction.y, e.direction.x);
        const local = multiply(translation(e.insert.x, e.insert.y, e.insert.z), multiply(rotationZ(ang), scaling(e.scale.x || 1, e.scale.y || 1, e.scale.z || 1)));
        const m = multiply(this.ocsM(ctx, e.extrusion), multiply(local, translation(-b.basePoint.x, -b.basePoint.y, -b.basePoint.z)));
        this.blockContents(b, e, m, ctx);
        return;
      }
      case 'MESH': {
        const r = this.resolve(e, ctx);
        // 평탄 자료를 바로 읽는다(src/core/meshdata.ts)
        const V = e.verts;
        // 모서리가 적어도 정점은 방문마다 모두 옮긴다
        this.prepWork += (V.length / 3) >> 3;
        const v: { x: number; y: number }[] = [];
        for (let i = 0; i + 2 < V.length; i += 3) v.push(applyXY(ctx.m, V[i]!, V[i + 1]!, V[i + 2]!));
        const E = e.edgePairs;
        if (E.length >= 2) for (let k = 0; k + 1 < E.length; k += 2) this.out.segment(v[E[k]!]!.x, v[E[k]!]!.y, v[E[k + 1]!]!.x, v[E[k + 1]!]!.y, r.style);
        else {
          const F = e.faceData;
          for (let k = 0; k < F.length; k += F[k]! + 1) {
            const n = F[k]!;
            for (let i = 0; i < n; i++) {
              const a = v[F[k + 1 + i]!];
              const b = v[F[k + 1 + ((i + 1) % n)]!];
              if (a && b) this.out.segment(a.x, a.y, b.x, b.y, r.style);
            }
          }
        }
        return;
      }
      case 'OLE2FRAME':
      case 'OLEFRAME': {
        const a = e.upperLeft;
        const b = e.lowerRight;
        // 위치를 모르는 OLE(R2000 이전 DWG·OLEFRAME — R2000+ DWG는 자료 머리에서 읽는다)는 원점의 점으로 그리지 않는다
        if (a.x === b.x && a.y === b.y) {
          this.warnInc('ole.no_position');
          return;
        }
        // 붙여 넣은 내용(OLE 미리 보기 그림)은 풀지 않고 틀만 그린다
        this.warnInc('ole.frame_only');
        const r = this.resolve(e, ctx);
        this.out.polyline(this.xf(ctx.m, [a.x, a.y, b.x, a.y, b.x, b.y, a.x, b.y], a.z), true, r.style);
        return;
      }
      case 'PDFUNDERLAY':
      case 'DWFUNDERLAY':
      case 'DGNUNDERLAY':
        this.underlay(e, ctx);
        return;
      case 'SHAPE': {
        // 도형 파일: 스타일 핸들의 글꼴, 없으면 이름으로 불러온 도형 파일에서 찾는다
        const st = e.styleHandle ? this.styleByHandle.get(e.styleHandle) : undefined;
        const found = this.findShape(st?.font, e.shapeNumber, e.name);
        if (!found) {
          this.warnInc('shape.unsupported');
          return;
        }
        // 525차: 크기가 0·음수면(규격 밖) 넣는 점 하나·건너편으로 뒤집힌 도형을 말없이 그리던 것을 반지름이 규격 밖인 원(522차)처럼 센다
        if (!(e.size > 0)) {
          this.warnInc('entity.failed');
          return;
        }
        const r = this.resolve(e, ctx);
        const m = this.ocsM(ctx, e.extrusion);
        const p = applyXY(m, e.insert.x, e.insert.y, e.insert.z);
        const k = e.size / (found.font.above || 1);
        const d = applyDir(m, Math.cos(e.rotation), Math.sin(e.rotation), 0);
        // 525차(리드): 너비 비율 음수는 옛 동작 그대로 좌우로 뒤집어 그린다 — 대칭 복사한 SHAPE가 음수 너비로 저장될 수 있어 규격 밖이라고
        // 단정할 근거가 없다(1로 그리면 바른 파일의 뒤집힌 도형을 말없이 되돌릴 수 있음 — 사용자 결정 거리). 0만 1
        this.emitShape(found.font.name, found.num, k, e.widthFactor || 1, e.oblique || 0, Math.atan2(d.y, d.x), p.x, p.y, r, planarScale(m));
        return;
      }
      case 'UNKNOWN':
        // 프록시 그림이 있으면 그것으로 그린다
        if (e.graphics?.length && this.proxy(e, ctx)) return;
        this.warnInc('entity.not_drawn');
        return;
      case 'REGION':
      case '3DSOLID':
      case 'BODY':
      case 'SURFACE':
      case 'PLANESURFACE':
      case 'EXTRUDEDSURFACE':
      case 'LOFTEDSURFACE':
      case 'REVOLVEDSURFACE':
      case 'SWEPTSURFACE':
      case 'NURBSURFACE': {
        // ACIS 자료에서 뽑은 모서리 선(io/acis.ts — AutoCAD의 와이어프레임처럼). 없으면 그리지 않는다
        const wires = (e as { wires?: Vec3[][] }).wires;
        if (!wires?.length) {
          this.warnInc('entity.not_drawn');
          return;
        }
        const r = this.resolve(e, ctx);
        for (const w of wires) this.stroke(this.xf3(ctx.m, w.flatMap((p) => [p.x, p.y, p.z])), false, r, ctx);
        return;
      }
      default:
        return;
    }
  }

  // -------------------------------------------------------------------------

  private point(p: Vec3, ext: Vec3 | undefined, e: Entity, ctx: Ctx): void {
    const r = this.resolve(e, ctx);
    const m = this.ocsM(ctx, ext);
    const c = applyXY(m, p.x, p.y, p.z);
    const mode = this.pdmode;
    let size = this.pdsize;
    if (size === 0) size = this.extentSize * 0.01;
    else if (size < 0) size = (this.extentSize * -size) / 100;
    const s = (size / 2) * planarScale(ctx.m);
    const base = mode & 7;
    if (base === 0) this.out.segment(c.x, c.y, c.x, c.y, r.style);
    else if (base === 2) {
      this.out.segment(c.x - s, c.y, c.x + s, c.y, r.style);
      this.out.segment(c.x, c.y - s, c.x, c.y + s, r.style);
    } else if (base === 3) {
      this.out.segment(c.x - s, c.y - s, c.x + s, c.y + s, r.style);
      this.out.segment(c.x - s, c.y + s, c.x + s, c.y - s, r.style);
    } else if (base === 4) this.out.segment(c.x, c.y, c.x, c.y + s, r.style);
    if (mode & 32) {
      const pts = arcPoints(c.x, c.y, s, 0, TAU, s * 0.01);
      this.out.polyline(pts, false, r.style);
    }
    if (mode & 64) this.out.polyline([c.x - s, c.y - s, c.x + s, c.y - s, c.x + s, c.y + s, c.x - s, c.y + s], true, r.style);
  }

  private lwpolyline(e: Extract<Entity, { type: 'LWPOLYLINE' }>, ctx: Ctx): void {
    const r = this.resolve(e, ctx);
    const m = this.ocsM(ctx, e.extrusion);
    const vs = e.verts;
    const n = lwCount(e);
    if (!n) return;
    const ew = e.widths;
    const cw = e.constantWidth;
    let wide = cw > 0;
    if (!wide && ew) for (let i = 0; i < ew.length && !wide; i++) wide = ew[i]! > 0;
    // 폭(정점 폭이 0이면 일정 폭)은 폭 있게 그릴 때만 만든다
    let ws: number[] | null = null;
    if (wide) {
      ws = [];
      for (let i = 0; i < n; i++) ws.push((ew ? ew[i * 2]! : 0) || cw, (ew ? ew[i * 2 + 1]! : 0) || cw);
    }
    this.polyCommon(vs, n, ws, e.closed, e.plinegen, m, e.elevation, r, ctx);
  }

  /**
   * 2D 폴리선 공통(경량 폴리선·POLYLINE 2D): xyb = 정점 평탄 좌표 [x, y, 볼록, …](앞 n개),
   * ws = 정점별 [시작 폭, 끝 폭, …](폭 있게 그릴 때만, 아니면 null).
   */
  private polyCommon(xyb: ArrayLike<number>, n: number, ws: readonly number[] | null, closed: boolean, plinegen: boolean, m: Mat, z: number, r: Resolved, ctx: Ctx): void {
    const tol = this.localTol(m);
    const focus = this.focusIn(m);
    if (n === 1) {
      const p = applyXY(m, xyb[0]!, xyb[1]!, z);
      this.out.segment(p.x, p.y, p.x, p.y, r.style);
      return;
    }
    const segCount = closed ? n : n - 1;
    if (ws) {
      const pat = this.pattern(r.linetype);
      if (pat && !this.piecesSpent()) {
        this.wideDashes(xyb, n, segCount, ws, plinegen, pat, m, z, r, ctx);
        return;
      }
      // 이웃한 곧은 세그먼트의 모서리는 비스듬히 맞댄다(754차 — PLINE 도움말 「intersections of adjacent wide polyline segments are usually beveled」)
      let start = closed ? this.wideJoint(xyb, n, ws, segCount - 1, 0) : null;
      for (let i = 0; i < segCount; i++) {
        const end = i + 1 < segCount ? this.wideJoint(xyb, n, ws, i, i + 1) : closed ? this.wideJoint(xyb, n, ws, i, 0) : null;
        const a = i * 3;
        const b = ((i + 1) % n) * 3;
        const ax = xyb[a]!;
        const ay = xyb[a + 1]!;
        const pts: number[] = [ax, ay];
        bulgePoints(ax, ay, xyb[b]!, xyb[b + 1]!, xyb[a + 2]!, tol, pts, focus);
        // 폭이 0인 세그먼트는 보통 선으로. 채우기를 끄면(FILLMODE 0) 폭의 윤곽만
        const sw = ws[i * 2]!;
        const ew = ws[i * 2 + 1]!;
        if (sw > 0 || ew > 0) this.wideStrip(pts, sw, ew, m, z, r, !this.fill, start ?? arcEdge(xyb, a, b, a, sw), end ?? arcEdge(xyb, a, b, b, ew));
        else this.stroke(this.xf(m, pts, z), false, r, ctx);
        start = end;
      }
      return;
    }
    if (plinegen || !this.pattern(r.linetype)) {
      const pts: number[] = [xyb[0]!, xyb[1]!];
      for (let i = 0; i < segCount; i++) {
        const a = i * 3;
        const b = ((i + 1) % n) * 3;
        bulgePoints(xyb[a]!, xyb[a + 1]!, xyb[b]!, xyb[b + 1]!, xyb[a + 2]!, tol, pts, focus);
      }
      if (closed) pts.length -= 2;
      this.stroke(this.xf(m, pts, z), closed, r, ctx);
      return;
    }
    // PLINEGEN이 없으면 무늬가 정점마다 다시 시작한다.
    for (let i = 0; i < segCount; i++) {
      const a = i * 3;
      const b = ((i + 1) % n) * 3;
      const ax = xyb[a]!;
      const ay = xyb[a + 1]!;
      const pts: number[] = [ax, ay];
      bulgePoints(ax, ay, xyb[b]!, xyb[b + 1]!, xyb[a + 2]!, tol, pts, focus);
      this.stroke(this.xf(m, pts, z), false, r, ctx);
    }
  }

  /**
   * 폭 있는 폴리선에 선종류를 입힌다(754차 — 전에는 폭이 있으면 늘 이어진 띠였다). 대시마다 띠 하나이고 모서리는 맞대지 않는다
   * (PLINE 도움말 「no beveling … when a dash-dot linetype is used」). 무늬는 세그먼트마다 다시 시작하고, PLINEGEN이면 정점을 지나 이어지되
   * 폭이 변하는 세그먼트가 있으면 이어지지 않는다(PEDIT 도움말 「Ltype gen does not apply to polylines with tapered segments」).
   */
  private wideDashes(xyb: ArrayLike<number>, n: number, segCount: number, ws: readonly number[], plinegen: boolean, pat: DashPattern, m: Mat, z: number, r: Resolved, ctx: Ctx): void {
    const tol = this.localTol(m);
    const focus = this.focusIn(m);
    let through = plinegen;
    for (let i = 0; i < segCount && through; i++) through = ws[i * 2] === ws[i * 2 + 1];
    this.out.dashed = true;
    const scale = r.ltscale * planarScale(ctx.m);
    for (let from = 0; from < segCount; from = through ? segCount : from + 1) {
      const to = through ? segCount : from + 1;
      const segs: { pts: number[]; s0: number; len: number; sw: number; ew: number; arc: ReturnType<typeof bulgeArc> }[] = [];
      const path: number[] = [];
      let at = 0;
      for (let i = from; i < to; i++) {
        const a = i * 3;
        const b = ((i + 1) % n) * 3;
        const pts: number[] = [xyb[a]!, xyb[a + 1]!];
        bulgePoints(xyb[a]!, xyb[a + 1]!, xyb[b]!, xyb[b + 1]!, xyb[a + 2]!, tol, pts, focus);
        const w = this.xf(m, pts, z);
        let len = 0;
        for (let k = 2; k < w.length; k += 2) len += Math.hypot(w[k]! - w[k - 2]!, w[k + 1]! - w[k - 1]!);
        for (let k = path.length ? 2 : 0; k < w.length; k++) path.push(w[k]!);
        segs.push({ pts, s0: at, len, sw: ws[i * 2]!, ew: ws[i * 2 + 1]!, arc: bulgeArc(xyb[a]!, xyb[a + 1]!, xyb[b]!, xyb[b + 1]!, xyb[a + 2]!) });
        at += len;
      }
      if (!(at > 0)) continue;
      const closed = through && segCount === n;
      if (closed) path.length -= 2;
      // 이어진 조각은 한 대시로 모은다 [시작, 끝, …]
      const eps = at * 1e-9;
      const runs: number[] = [];
      const work: DashWork = { n: 0 };
      const before = this.out.effort;
      // 장면 일이 한도를 넘었으면 이어진 띠로
      if (this.piecesSpent()) runs.push(0, at);
      else dashPolyline(path, closed, pat, (x0, y0, x1, y1, s) => {
        const e = s + Math.hypot(x1 - x0, y1 - y0);
        if (runs.length && e > s && runs[runs.length - 1]! > runs[runs.length - 2]! && Math.abs(runs[runs.length - 1]! - s) <= eps) runs[runs.length - 1] = e;
        else runs.push(s, e);
      }, undefined, work, scale);
      let k = 0;
      for (let j = 0; j < runs.length; j += 2) {
        const a = runs[j]!;
        const b = runs[j + 1]!;
        while (k + 1 < segs.length && segs[k]!.s0 + segs[k]!.len <= a + (b > a ? eps : 0)) k++;
        for (let q = k; q < segs.length && (q === k || segs[q]!.s0 < b - eps); q++) {
          const g = segs[q]!;
          if (!(g.len > 0)) continue;
          const t0 = Math.max(0, (a - g.s0) / g.len);
          const t1 = Math.min(1, (b - g.s0) / g.len);
          const part = subPath(g.pts, t0, Math.max(t0, t1));
          const w0 = g.sw + (g.ew - g.sw) * t0;
          const w1 = g.sw + (g.ew - g.sw) * Math.max(t0, t1);
          if (!(w0 > 0 || w1 > 0)) this.out.polyline(this.xf(m, part, z), false, r.style);
          else if (b > a) this.wideStrip(part, w0, w1, m, z, r, !this.fill, null, null, g.arc);
          else if (g.arc) this.out.polyline(this.xf(m, radialEdge(g.arc, part[0]!, part[1]!, w0)!, z), false, r.style);
          else {
            // 점은 폭을 가로지르는 선
            const l = Math.hypot(part[2]! - part[0]!, part[3]! - part[1]!) || 1;
            const nx = (-(part[3]! - part[1]!) / l) * (w0 / 2);
            const ny = ((part[2]! - part[0]!) / l) * (w0 / 2);
            this.out.polyline(this.xf(m, [part[0]! - nx, part[1]! - ny, part[0]! + nx, part[1]! + ny], z), false, r.style);
          }
        }
      }
      this.settleIdle(work.n, before);
      if (work.limited) this.warnInc('linetype.dash_limited');
    }
  }

  /**
   * 이웃한 두 곧은 세그먼트(i → j)의 왼쪽·오른쪽 가장자리가 만나는 점 [왼x, 왼y, 오x, 오y](로컬). 맞대지 않으면 null:
   * 호가 끼거나(접하는 호는 가장자리가 이미 이어진다) 나란하거나, 아주 뾰족하거나(폭 반의 4배보다 멀리 나가면), 안쪽 점이 세그먼트의 반을 넘는 것(양 끝이 엇갈린다)
   */
  private wideJoint(xyb: ArrayLike<number>, n: number, ws: readonly number[], i: number, j: number): [number, number, number, number] | null {
    if (i === j || xyb[i * 3 + 2] || xyb[j * 3 + 2]) return null;
    const we = ws[i * 2 + 1]!;
    const wsj = ws[j * 2]!;
    if (!(we > 0) || !(wsj > 0)) return null;
    const px = xyb[j * 3]!;
    const py = xyb[j * 3 + 1]!;
    const k = ((j + 1) % n) * 3;
    const ax = px - xyb[i * 3]!;
    const ay = py - xyb[i * 3 + 1]!;
    const bx = xyb[k]! - px;
    const by = xyb[k + 1]! - py;
    const la = Math.hypot(ax, ay);
    const lb = Math.hypot(bx, by);
    if (!(la > 0) || !(lb > 0) || Math.abs(ax * by - ay * bx) < 1e-9 * la * lb) return null;
    const wa = ws[i * 2]!;
    const wb = ws[j * 2 + 1]!;
    const out: number[] = [];
    for (const side of [1, -1]) {
      // 가장자리 선: 정점 쪽 점과 방향(폭이 변하면 중심선과 나란하지 않다). 방향의 길이가 세그먼트 하나
      const h = side / 2;
      const p0x = px - (ay / la) * we * h;
      const p0y = py + (ax / la) * we * h;
      const ux = ax - (ay / la) * (we - wa) * h;
      const uy = ay + (ax / la) * (we - wa) * h;
      const q0x = px - (by / lb) * wsj * h;
      const q0y = py + (bx / lb) * wsj * h;
      const vx = bx - (by / lb) * (wb - wsj) * h;
      const vy = by + (bx / lb) * (wb - wsj) * h;
      const det = ux * vy - uy * vx;
      if (Math.abs(det) < 1e-9 * la * lb) return null;
      const t = ((q0x - p0x) * vy - (q0y - p0y) * vx) / det;
      const x = p0x + ux * t;
      const y = p0y + uy * t;
      const u = Math.abs(vx) > Math.abs(vy) ? (x - q0x) / vx : (y - q0y) / vy;
      if (t < -0.5 - 1e-9 || u > 0.5 + 1e-9 || Math.hypot(x - px, y - py) > 2 * Math.max(we, wsj)) return null;
      out.push(x, y);
    }
    return out as [number, number, number, number];
  }

  /** 폭 있는 선분(로컬 점 배열, 시작·끝 폭) → 삼각형 띠. start·end = 모서리에서 맞댄 끝 점(wideJoint), arc = 이 띠가 놓인 호(폭을 화면 현이 아니라 호의 접선에 수직으로 — 757차) */
  private wideStrip(pts: number[], sw: number, ew: number, m: Mat, z: number, r: Resolved, outline = false, start: readonly number[] | null = null, end: readonly number[] | null = null, arc: ReturnType<typeof bulgeArc> = null): void {
    const n = pts.length >> 1;
    if (n < 2) return;
    let total = 0;
    const acc: number[] = [0];
    for (let i = 1; i < n; i++) {
      total += Math.hypot(pts[i * 2]! - pts[i * 2 - 2]!, pts[i * 2 + 1]! - pts[i * 2 - 1]!);
      acc.push(total);
    }
    const left: number[] = [];
    const right: number[] = [];
    for (let i = 0; i < n; i++) {
      const t = total > 0 ? acc[i]! / total : 0;
      const w = (sw + (ew - sw) * t) / 2;
      const edge = radialEdge(arc, pts[i * 2]!, pts[i * 2 + 1]!, w * 2);
      if (edge) {
        left.push(edge[0], edge[1]);
        right.push(edge[2], edge[3]);
        continue;
      }
      // 접선(앞뒤 평균)
      const i0 = Math.max(0, i - 1);
      const i1 = Math.min(n - 1, i + 1);
      let tx = pts[i1 * 2]! - pts[i0 * 2]!;
      let ty = pts[i1 * 2 + 1]! - pts[i0 * 2 + 1]!;
      const l = Math.hypot(tx, ty) || 1;
      tx /= l;
      ty /= l;
      left.push(pts[i * 2]! - ty * w, pts[i * 2 + 1]! + tx * w);
      right.push(pts[i * 2]! + ty * w, pts[i * 2 + 1]! - tx * w);
    }
    if (start) {
      [left[0], left[1], right[0], right[1]] = start as [number, number, number, number];
    }
    if (end) {
      const o = n * 2 - 2;
      [left[o], left[o + 1], right[o], right[o + 1]] = end as [number, number, number, number];
    }
    const L = this.xf(m, left, z);
    const R = this.xf(m, right, z);
    if (outline) {
      for (const pl of stripOutline(L, R)) this.out.polyline(pl, false, r.style);
      return;
    }
    for (let i = 0; i + 1 < n; i++) {
      const a = i * 2;
      const b = (i + 1) * 2;
      this.out.triangle(L[a]!, L[a + 1]!, R[a]!, R[a + 1]!, L[b]!, L[b + 1]!, r.style);
      this.out.triangle(R[a]!, R[a + 1]!, R[b]!, R[b + 1]!, L[b]!, L[b + 1]!, r.style);
    }
  }

  private polyline(e: Extract<Entity, { type: 'POLYLINE' }>, ctx: Ctx): void {
    const r = this.resolve(e, ctx);
    // 정점 평탄 좌표를 바로 읽는다(src/core/polyverts.ts). 틀 정점(16)은 그리지 않는다
    const V = e.verts;
    const F = e.vflags;
    const nAll = (V.length / 3) | 0;
    if (e.kind === '2d') {
      const m = this.ocsM(ctx, e.extrusion);
      const B = e.bulges;
      const W = e.widths;
      let wide = e.defaultStartWidth > 0 || e.defaultEndWidth > 0;
      if (!wide && W) {
        for (let i = 0; i < nAll; i++) {
          if (F && F[i]! & 16) continue;
          if (W[i * 2]! > 0 || W[i * 2 + 1]! > 0) {
            wide = true;
            break;
          }
        }
      }
      const xyb: number[] = [];
      let ws: number[] | null = wide ? [] : null;
      let n = 0;
      for (let i = 0; i < nAll; i++) {
        if (F && F[i]! & 16) continue;
        xyb.push(V[i * 3]!, V[i * 3 + 1]!, B ? B[i]! : 0);
        if (ws) ws.push(W ? W[i * 2]! : 0, W ? W[i * 2 + 1]! : 0);
        n++;
      }
      // 맞춤(curve-fit) 폴리선도 정점의 볼록도가 실제 호다
      this.polyCommon(xyb, n, ws, (e.flags & 1) !== 0, (e.flags & 128) !== 0, m, e.elevation, r, ctx);
      return;
    }
    if (e.kind === '3d') {
      const flat: number[] = [];
      for (let i = 0; i < nAll; i++) if (!(F && F[i]! & 16)) flat.push(V[i * 3]!, V[i * 3 + 1]!, V[i * 3 + 2]!);
      const pts = this.xf3(ctx.m, flat);
      this.stroke(pts, (e.flags & 1) !== 0, r, ctx);
      return;
    }
    // 메시·폴리페이스는 면이 적어도 정점은 방문마다 모두 옮긴다(망가진 M × N은 옮긴 뒤에 그냥 돌아간다)
    this.prepWork += nAll >> 3;
    if (e.kind === 'mesh') {
      const M = e.mCount;
      const N = e.nCount;
      const v: { x: number; y: number }[] = [];
      for (let i = 0; i < nAll; i++) v.push(applyXY(ctx.m, V[i * 3]!, V[i * 3 + 1]!, V[i * 3 + 2]!));
      if (M * N > v.length || M < 1 || N < 1) return;
      const closedM = (e.flags & 1) !== 0;
      const closedN = (e.flags & 32) !== 0;
      for (let i = 0; i < M; i++)
        for (let j = 0; j < N; j++) {
          const a = v[i * N + j]!;
          if (j + 1 < N || closedN) {
            const b = v[i * N + ((j + 1) % N)]!;
            this.out.segment(a.x, a.y, b.x, b.y, r.style);
          }
          if (i + 1 < M || closedM) {
            const b = v[((i + 1) % M) * N + j]!;
            this.out.segment(a.x, a.y, b.x, b.y, r.style);
          }
        }
      return;
    }
    // 폴리페이스: 좌표 정점(메시 정점 플래그 64이거나 면 번호가 없는 것)과 면 레코드
    const FR = e.faceRecs;
    const pts: { x: number; y: number }[] = [];
    for (let i = 0; i < nAll; i++) if ((F && F[i]! & 64) || !FR?.[i]) pts.push(applyXY(ctx.m, V[i * 3]!, V[i * 3 + 1]!, V[i * 3 + 2]!));
    if (!FR) return;
    for (let k = 0; k < nAll; k++) {
      const idx = FR[k];
      if (!idx || (F && F[k]! & 64)) continue;
      for (let i = 0; i < idx.length; i++) {
        const a = idx[i]!;
        if (a < 0) continue; // 숨긴 모서리
        const b = Math.abs(idx[(i + 1) % idx.length]!);
        const pa = pts[Math.abs(a) - 1];
        const pb = pts[b - 1];
        if (pa && pb) this.out.segment(pa.x, pa.y, pb.x, pb.y, r.style);
      }
    }
  }

  private spline(e: Extract<Entity, { type: 'SPLINE' }>, ctx: Ctx): void {
    const r = this.resolve(e, ctx);
    const tol = this.localTol(ctx.m);
    // 조정점은 평탄 좌표(src/core/flat3.ts) — 곡선 계산에만 잠깐 풀어 쓴다
    let ctrl = splineCtrl(e);
    let knots = e.knots;
    let degree = e.degree;
    let weights = e.weights;
    if (ctrl.length < 2 && fitCount(e) >= 2) {
      const fit: FitWork = { n: 0 };
      const s = fitPointsCurve(e, fit);
      this.countFit(fit);
      ctrl = s.ctrl;
      knots = s.knots;
      degree = s.degree;
      weights = undefined;
    }
    // 차수가 1보다 작거나(규격 밖 — DXF 71은 1 이상) 조정점이 하나 이하면 곡선이 없다 — nurbsPoints가 차수를 1로 올려
    // 조정점 꺾은선·점 하나로 말없이 그리던 것을, 반지름이 규격 밖인 원·호(522차)처럼 그리지 않고 센다(523차)
    if (!(degree >= 1) || ctrl.length < 2) {
      this.warnInc('entity.failed');
      return;
    }
    // 매듭이 모두 같으면 조각 없이 조정점만 푼다
    this.prepWork += ctrl.length >> 3;
    // 실제 차수는 조정점 수로도 줄어든다(geom/curves.ts)
    const real = Math.min(degree, ctrl.length - 1);
    if (real > SPLINE_MAX_DEGREE) this.warnInc('spline.degree_limited');
    const pts3 = nurbsPoints(degree, knots, ctrl, weights, tol, this.focusIn(ctx.m));
    // 곡선 위 점 하나에 차수의 제곱만큼 계산한다(보통 차수 3은 조각 수 안쪽)
    const p = Math.min(real, SPLINE_MAX_DEGREE);
    this.prepWork += (pts3.length / 3) * (p * p >> 6);
    this.stroke(this.xf3(ctx.m, pts3), false, r, ctx);
  }

  /** 맞춤점 보간의 일을 준비 일에 더하고, 꺾은선으로 둔 곡선을 알린다 */
  private countFit(fit: FitWork): void {
    this.prepWork += fit.n;
    if (fit.limited) this.warnInc('spline.fit_limited');
  }

  private text(e: TextEntity, ctx: Ctx): void {
    // 블록 안의 속성 정의는 상수만 그리고, 상수도 참조의 속성처럼 ATTMODE(ATTDISP)와 보이지 않음을 따른다(758차 — 전에는 상수는 늘 나왔다)
    if (e.type === 'ATTRIB' || (e.type === 'ATTDEF' && ctx.inBlock)) {
      const flags = (e as { attFlags?: number }).attFlags ?? 0;
      if (this.attmode === 0 || (flags & 1 && this.attmode !== 2) || (e.type === 'ATTDEF' && !(flags & 2))) return;
    }
    const mt = (e as { mtext?: Extract<Entity, { type: 'MTEXT' }> }).mtext;
    if (mt && (e.type === 'ATTRIB' || e.type === 'ATTDEF')) {
      this.mtext({ ...mt, layer: e.layer, color: e.color, linetype: e.linetype, lineweight: e.lineweight, transparency: e.transparency, handle: e.handle }, ctx);
      return;
    }
    const r = this.resolve(e, ctx);
    const style = this.doc.textStyles.get(tableKey(e.style));
    let text = e.text;
    if (e.type === 'ATTDEF' && !ctx.inBlock) text = (e as { tag?: string }).tag ?? text;
    this.prepWork += text.length >> 1;
    const lay = this.opt.text.layoutText({
      text,
      insert: e.insert,
      alignPoint: e.alignPoint,
      height: e.height,
      rotation: e.rotation,
      widthFactor: e.widthFactor,
      oblique: e.oblique,
      generation: e.generation,
      halign: e.halign,
      valign: e.valign,
      style,
    });
    const m = this.ocsM(ctx, e.extrusion);
    const world = this.planar(m, e.insert.z);
    if (this.qtext) return this.qtextBoxes(lay, world, r);
    this.fieldBackground(e, lay, world, r);
    this.emitText(lay, world, r, ctx);
  }

  /** 여러 단 문자 묶음의 다른 단 → 단 폭(못 찾고 색인 수가 바뀌었으면 다시 만든다 — 편집으로 새 묶음이 생긴 때) */
  private columnMembers(): Map<string, number> {
    const size = this.doc.entityIndex.size;
    if (!this.memberWidths || this.memberWidths.size !== size) this.memberWidths = { size, map: memberColumnWidths(this.doc) };
    return this.memberWidths.map;
  }

  private mtext(e: Extract<Entity, { type: 'MTEXT' }>, ctx: Ctx): void {
    const r = this.resolve(e, ctx);
    const style = this.doc.textStyles.get(tableKey(e.style));
    this.prepWork += e.text.length >> 1;
    // R2000~R2013 꼴 여러 단 문자의 단은 단 폭으로 줄을 나눈다(다른 단 41은 전체 폭이다)
    const wrap = e.xdata ? columnWrapWidth(e, () => this.columnMembers()) : undefined;
    const lay = this.opt.text.layoutMText({
      text: e.text,
      height: e.height,
      width: wrap ?? e.width,
      attachment: e.attachment,
      lineSpacingStyle: e.lineSpacingStyle,
      lineSpacingFactor: e.lineSpacingFactor,
      style,
      columns: e.columns && e.columns.count > 1 ? e.columns : undefined,
      rectHeight: e.rectHeight,
      // 배경 상자는 채움(1·2)이나 테두리(16 — AutoCAD Text Frame, 채움과 따로 켜는 특성)가 있을 때 — 테두리만이어도 같은 상자(672차)
      background: e.backgroundFlags & 19 ? { scale: e.backgroundScale } : undefined,
      frame: (e.backgroundFlags & 16) !== 0,
    });
    // 문자 평면: X축 = 방향, 법선 = extrusion
    const n = e.extrusion ?? { x: 0, y: 0, z: 1 };
    let dx: Vec3;
    if (e.direction) dx = e.direction;
    else {
      const o = ocsMatrix(e.extrusion);
      const c = Math.cos(e.rotation);
      const s = Math.sin(e.rotation);
      dx = o ? { x: o[0]! * c + o[1]! * s, y: o[4]! * c + o[5]! * s, z: o[8]! * c + o[9]! * s } : { x: c, y: s, z: 0 };
    }
    const l = Math.hypot(dx.x, dx.y, dx.z) || 1;
    const ux = { x: dx.x / l, y: dx.y / l, z: dx.z / l };
    const uy = { x: n.y * ux.z - n.z * ux.y, y: n.z * ux.x - n.x * ux.z, z: n.x * ux.y - n.y * ux.x };
    const S = this.scratch;
    const local = S[0]!;
    local[0] = ux.x;
    local[1] = uy.x;
    local[2] = n.x;
    local[3] = e.insert.x;
    local[4] = ux.y;
    local[5] = uy.y;
    local[6] = n.y;
    local[7] = e.insert.y;
    local[8] = ux.z;
    local[9] = uy.z;
    local[10] = n.z;
    local[11] = e.insert.z;
    const m = multiplyInto(S[1]!, ctx.m, local);
    const world = this.planar(m, 0);
    if (lay.background) {
      const [x0, y0, x1, y1] = lay.background;
      const q = [x0, y0, x1, y0, x1, y1, x0, y1];
      const w: number[] = [];
      for (let i = 0; i < 8; i += 2) w.push(world[0] * q[i]! + world[2] * q[i + 1]! + world[4], world[1] * q[i]! + world[3] * q[i + 1]! + world[5]);
      if (e.backgroundFlags & 3) {
        const bgStyle = e.backgroundFlags & 2 || !e.backgroundColor ? this.backgroundStyle(r) : this.styleWithColor(r, e.backgroundColor, ctx);
        this.out.triangle(w[0]!, w[1]!, w[2]!, w[3]!, w[4]!, w[5]!, bgStyle);
        this.out.triangle(w[0]!, w[1]!, w[4]!, w[5]!, w[6]!, w[7]!, bgStyle);
      }
      if (lay.frame) this.out.polyline(w, true, r.style);
    }
    if (this.qtext) return this.qtextBoxes(lay, world, r);
    this.fieldBackground(e, lay, world, r);
    this.emitText(lay, world, r, ctx);
  }

  private insert(e: InsertEntity, ctx: Ctx): void {
    const key = tableKey(e.block);
    const b = this.doc.blocks.get(key) ?? this.genBlocks.get(key);
    if (!b) {
      this.warnInc('block.missing');
      return;
    }
    if (ctx.depth >= MAX_DEPTH || ctx.chain.includes(key)) {
      this.warnInc('block.recursive');
      return;
    }
    const om = this.ocsM(ctx, e.extrusion);
    const sx = e.scale.x || 1;
    const sy = e.scale.y || 1;
    const sz = e.scale.z || 1;
    const { rows, cols, cut } = minsertGrid(e);
    if (cut) this.warnInc('block.expansion_limit');
    // 앞선 최상위 객체의 조각은 블록 일이 아니다
    if (ctx.depth === 0) this.blockBase = this.out.effort;
    cells: for (let rI = 0; rI < rows; rI++)
      for (let cI = 0; cI < cols; cI++) {
        this.blockVisits++;
        if (this.blockStop) break cells;
        // 같은 계산(multiply 순서)을 임시 행렬로 한다: 블록 참조마다 형식 배열 10개를 만들지 않게
        const S = this.scratch;
        multiplyInto(S[2]!, setTranslation(S[0]!, cI * e.columnSpacing, rI * e.rowSpacing, 0), setScaling(S[1]!, sx, sy, sz));
        multiplyInto(S[3]!, setRotationZ(S[0]!, e.rotation), S[2]!);
        const local = multiplyInto(S[4]!, setTranslation(S[1]!, e.insert.x, e.insert.y, e.insert.z), S[3]!);
        // 깊이마다 행렬 하나를 되쓴다: 이 칸을 다 그릴 때까지만 쓰고, 안쪽 블록은 더 깊은 자리를 쓴다
        const m = multiplyInto(this.depthMats[ctx.depth]!, om, multiplyInto(S[5]!, local, setTranslation(S[0]!, -b.basePoint.x, -b.basePoint.y, -b.basePoint.z)));
        // 493차: 나올 수 없는 배치(±1E300 꼴 배율·삽입점·기준점·간격)의 칸은 그리지 않는다 — 그리면 범위·화면 좌표가 망가진다
        if (!placementOk(m)) {
          this.warnInc('entity.failed');
          continue;
        }
        const clip = this.xclipPolygon(e, m);
        if (clip) this.out.pushClip(clip.poly, clip.inverted);
        this.blockContents(b, e, m, ctx);
        if (clip) {
          this.out.popClip();
          // 자르기 경계 틀(XCLIPFRAME 1 보이고 출력, 2(기본) 화면에만)
          const xf = this.doc.header.get('$XCLIPFRAME');
          if (clip.frame) {
            const style = this.resolve(e, ctx).style;
            this.border(clip.poly, xf === 1 ? style : this.noPlotStyle(style), xf === undefined || xf === 1 || xf === 2);
          }
        }
      }
    // 속성은 블록 참조와 같은 공간에 있다
    if (e.attribs.length) {
      const r = this.resolve(e, ctx);
      const child = this.childCtx(e, ctx, r, ctx.m);
      // 블록 안 참조의 속성은 참조마다 다시 그리므로 객체와 같이 센다(최상위 참조의 속성은 파일 크기만큼이다)
      const nested = ctx.depth > 0;
      for (const a of e.attribs) {
        if (nested) {
          this.blockVisits++;
          if (this.blockStop) break;
        }
        const before = this.out.effort;
        this.prepWork = 0;
        this.text(a as unknown as TextEntity, { ...child, inBlock: false });
        if (nested) this.settleWork(before);
      }
    }
  }

  /** 확장 사전 → ACAD_FILTER → SPATIAL 필터. 사전 항목을 훑으므로 사전마다 한 번만 찾는다(다중 삽입의 칸마다 부른다) */
  private xclipFilter(xdict: string): SpatialFilterObject | null {
    const hit = this.xclipFilters.get(xdict);
    if (hit !== undefined) return hit;
    const dict = (h: string | undefined) => {
      const o = h ? this.doc.objects.get(h) : undefined;
      return o && (o.type === 'DICTIONARY' || o.type === 'ACDBDICTIONARYWDFLT') ? (o as DictionaryObject) : null;
    };
    const entry = (d: DictionaryObject | null, k: string) => {
      if (!d) return undefined;
      for (const [n, h] of d.entries) if (n.toUpperCase() === k) return h;
      return undefined;
    };
    const fh = entry(dict(xdict), 'ACAD_FILTER');
    // 필터 사전은 여러 확장 사전이 함께 가리킬 수 있어(항목 10만 개 사전 하나를 참조 2,000개가 가리키면 3.4초였다) 사전마다 한 번만 훑는다
    let sh: string | undefined;
    if (fh !== undefined) {
      if (this.filterSpatial.has(fh)) sh = this.filterSpatial.get(fh);
      else this.filterSpatial.set(fh, (sh = entry(dict(fh), 'SPATIAL')));
    }
    const sf = sh ? this.doc.objects.get(sh) : undefined;
    const f = sf && sf.type === 'SPATIAL_FILTER' ? (sf as SpatialFilterObject) : null;
    this.xclipFilters.set(xdict, f);
    return f;
  }

  /**
   * XCLIP: 블록 참조의 확장 사전 → ACAD_FILTER → SPATIAL 필터의 경계를 월드 다각형으로.
   * 경계는 클립할 때의 좌표(clipTransform으로 WCS) → inverseBlockTransform으로 블록 좌표 → 지금 변환 m으로 월드.
   */
  private xclipPolygon(e: InsertEntity, m: Mat): { poly: number[]; inverted: boolean; frame: boolean } | null {
    if (!e.xdict) return null;
    const f = this.xclipFilter(e.xdict);
    // 그룹 71(displayBoundary)은 자르기 사용 여부다(XCLIP 켜기·끄기). 틀 표시는 $XCLIPFRAME
    if (!f || !f.displayBoundary) return null;
    const { pts, inverted } = filterBoundary(f);
    if (pts.length < 3) return null;
    // 칸마다 경계를 다시 계산한다(점이 유한하지 않아 자르기를 버리는 경계도 다 훑은 뒤에 안다)
    this.blockVisits += pts.length;
    const apply43 = (M: number[], x: number, y: number, z: number) =>
      M.length >= 12 ? { x: M[0]! * x + M[1]! * y + M[2]! * z + M[3]!, y: M[4]! * x + M[5]! * y + M[6]! * z + M[7]!, z: M[8]! * x + M[9]! * y + M[10]! * z + M[11]! } : { x, y, z };
    const poly: number[] = [];
    for (const p of pts) {
      // 경계 평면(원점·법선) → 클립 변환 → 블록 좌표 → 월드
      const om = ocsMatrix(f.normal);
      const w0 = om ? apply(om, p.x, p.y, 0) : { x: p.x, y: p.y, z: 0 };
      w0.x += f.origin.x;
      w0.y += f.origin.y;
      w0.z += f.origin.z;
      const w1 = apply43(f.clipTransform, w0.x, w0.y, w0.z);
      const bp = apply43(f.inverseBlockTransform, w1.x, w1.y, w1.z);
      const q = applyXY(m, bp.x, bp.y, bp.z);
      poly.push(q.x, q.y);
    }
    if (!poly.every(Number.isFinite)) return null;
    return { poly, inverted, frame: true };
  }

  private childCtx(parent: Entity, ctx: Ctx, r: Resolved, m: Mat): Ctx {
    const spec = this.styles.specs[r.style]!;
    let lw = ctx.byLineweight;
    if (parent.lineweight === -1) lw = { kind: WidthKind.Layer, value: r.layer };
    else if (parent.lineweight >= 0) lw = { kind: WidthKind.Value, value: parent.lineweight };
    else if (parent.lineweight === -3) lw = { kind: WidthKind.Default, value: 0 };
    return {
      m,
      layer: r.layer,
      byColor: { kind: spec.colorKind, value: spec.color },
      byLinetype: r.linetype,
      byLineweight: lw,
      byAlpha: spec.alpha === -1 ? -3 - r.layer : spec.alpha,
      freeze: this.freezeWith(ctx.freeze, r.layer),
      depth: ctx.depth + 1,
      chain: ctx.chain,
      dimBlock: false,
      inBlock: true,
      z0: ctx.z0,
      z1: ctx.z1,
    };
  }

  /** 부착한 객체의 특성(같은 값이면 한 객체를 함께 쓴다) */
  private xrefBy({ byColor: c, byLineweight: w, byAlpha, byLinetype }: Ctx): XrefBy {
    const key = `${c.kind}:${c.value}|${w.kind}:${w.value}|${byAlpha}|${byLinetype}`;
    let by = this.xrefBys.get(key);
    if (!by) {
      by = { linetype: byLinetype };
      const layer = (i: number) => ({ layer: this.layers[i]?.name ?? '0' });
      if (c.kind !== ColorKind.Block) by.color = c.kind === ColorKind.Layer ? layer(c.value) : c.kind === ColorKind.Rgb ? { rgb: c.value } : { aci: c.value };
      if (w.kind !== WidthKind.Block) by.width = w.kind === WidthKind.Layer ? layer(w.value) : w.kind === WidthKind.Value ? w.value : -3;
      if (byAlpha !== -2) by.alpha = byAlpha < 0 ? layer(-3 - byAlpha) : byAlpha;
      this.xrefBys.set(key, by);
    }
    return by;
  }
  private readonly xrefBys = new Map<string, XrefBy>();

  private blockContents(b: BlockDef, parent: Entity, m: Mat, ctx: Ctx, dimBlock = false): void {
    // 최상위 블록 하나가 그린 조각을 센다(안쪽 블록은 그 안에 들어간다)
    const top = ctx.depth === 0;
    if (top) this.blockBase = this.out.effort;
    if (b.flags & 4 && !b.entities.length) {
      // 외부 참조: 참조 파일의 모형 장면을 이 변환으로 그리도록 인스턴스만 남긴다(파일을 연결했을 때 화면이 그린다)
      const r = this.resolve(parent, ctx);
      const style = this.styles.intern({ ...hiddenStyleSpec(), alpha: 255, flags: 0, freezeLayers: this.freezeWith(ctx.freeze, r.layer) });
      this.out.xref(tableKey(b.name), [m[0]!, m[4]!, m[1]!, m[5]!, m[3]!, m[7]!], style, this.layers[r.layer]?.name, this.xrefBy(this.childCtx(parent, ctx, r, m)));
      this.warnInc('xref.not_loaded');
    } else {
      if (this.blockSpent()) return;
      const r = this.resolve(parent, ctx);
      const child = this.childCtx(parent, ctx, r, m);
      child.chain = [...ctx.chain, tableKey(b.name)];
      child.dimBlock = dimBlock;
      this.children(this.ordered(b), child);
    }
    if (top) {
      this.blockPieces += this.out.effort - this.blockBase;
      this.blockBase = this.out.effort;
    }
  }

  // -------------------------------------------------------------------------
  // 치수·지시선
  // -------------------------------------------------------------------------

  private dimVars(styleName: string, overrides: Record<number, string | number> | undefined, e?: { dimType?: number; subtype?: string; xdata?: DimensionEntity['xdata'] }): Record<string, number | string> {
    // 그 종류의 하위 스타일(이름$2 등)이 있으면 그것(AutoCAD와 같다), 표에 없는 이름이면 STANDARD — 676차: 편집 커널·조회와 같은 고르기 한 곳
    const ds: DimStyle | undefined = dimStyleOf(this.doc, { dimStyle: styleName, dimType: e?.dimType, subtype: e?.subtype });
    // 675차: 스타일의 빈 칸은 처음 값, 머리말 $DIM…은 스타일이 없을 때만 — 머리말을 훑을 때만 준비 일로 센다
    if (!ds) {
      let dims = 0;
      for (const k of this.doc.header.keys()) if (k.startsWith('$DIM')) dims++;
      this.prepWork += dims >> 1;
    }
    // 678차: 스타일 고르기·채움·옛 변수·확장 자료·객체 재지정 풀기(핸들 코드 340~347 → 이름·옛 DIMUNIT 270 → DIMLUNIT·DIMFRAC)를 편집 커널·
    // 조회와 같은 한 곳(`rawDimVars`)으로 — 전에는 재지정을 DIM_VAR_CODES 날 값으로만 덮어, 340 DIMTXSTY 핸들 재지정이 있는 블록 없는 치수의
    // 간단 그리기 글이 글 스타일을 못 찾고(기본 글꼴) 편집 뒤 다시 지은 블록·조회는 그 스타일이었다
    return rawDimVars(this.doc, { dimStyle: styleName, overrides, dimType: e?.dimType, subtype: e?.subtype, xdata: e?.xdata });
  }

  private dimension(e: DimensionEntity, ctx: Ctx): void {
    const b = e.block ? this.blockNamed(e.block) : undefined;
    if (b && b.entities.length) {
      if (ctx.chain.includes(tableKey(b.name)) || ctx.depth >= MAX_DEPTH) return;
      // 치수 블록의 내용은 치수의 OCS에 있다.
      let m = withOcs(ctx.m, e.extrusion);
      m = multiply(m, translation(0, 0, e.textMid.z));
      if (e.insertPoint && (e.insertPoint.x || e.insertPoint.y)) m = multiply(translation(e.insertPoint.x, e.insertPoint.y, 0), m);
      this.blockContents(b, e, m, ctx, !!ocsMatrix(e.extrusion));
      return;
    }
    // 치수 하나를 만드는 데 조각 수백 개 그리는 시간이 든다(안쪽 블록의 객체마다 준비 일을 새로 세므로 바로 더한다)
    if (ctx.depth > 0) this.blockVisits += 150;
    // 치수 블록이 없는 파일(다른 프로그램이 만든 DXF 등): 치수를 만들 때와 같은 생성기로 치수 스타일·재지정대로 다시 만들어 그린다
    let geo: DimensionGeometry | null = null;
    try {
      geo = generateDimensionGeometry(this.doc, e);
    } catch {
      geo = null;
    }
    // 그리기 알림은 지은 뒤에 고른다(733차 — 전에는 짓기 전에 dimension.generated를 세어, 생성기가 아무것도 내지 못해 정의점으로 간단히 그린 치수(종류 7 등)에도
    // 「(저장하면 이 그림으로 블록을 지어 넣습니다)」라 했다; 그 치수는 쓰기도 지을 수 없어 빈 블록으로 쓴다 — io/dimblock.ts)
    if (geo?.entities.length) {
      this.warnInc('dimension.generated');
      for (const ab of geo.arrowBlocks) {
        const k = tableKey(ab.name);
        if (!this.doc.blocks.has(k) && !this.genBlocks.has(k)) this.genBlocks.set(k, { name: ab.name, handle: '', recordHandle: '', basePoint: { x: 0, y: 0, z: 0 }, flags: 0, entities: ab.entities });
      }
      const blk: BlockDef = { name: `*DIMGEN${e.handle}`, handle: '', recordHandle: '', basePoint: { x: 0, y: 0, z: 0 }, flags: 1, entities: geo.entities };
      let m = withOcs(ctx.m, e.extrusion);
      m = multiply(m, translation(0, 0, e.textMid.z));
      this.blockContents(blk, e, m, ctx, !!ocsMatrix(e.extrusion));
      return;
    }
    this.warnInc('dimension.simple');
    this.simpleDimension(e, ctx);
  }

  /** 치수 블록이 없는 파일: 정의점으로 간단히 그린다 */
  private simpleDimension(e: DimensionEntity, ctx: Ctx): void {
    const r = this.resolve(e, ctx);
    const v = this.dimVars(e.dimStyle, e.overrides, e);
    const scale = num(v.DIMSCALE, 1) || 1;
    const asz = num(v.DIMASZ, 2.5) * scale;
    const txt = num(v.DIMTXT, 2.5) * scale;
    const m = ctx.m;
    // 그림은 블록 좌표(정의점 그대로)에서 셈하고 선·화살촉·글에 참조 행렬 m을 곱한다(535차 — 530차 지시선 길): 전에는 정의점만 m으로
    // 옮기고 화살촉(DIMASZ)·글 높이(DIMTXT)는 세계 크기, 회전 치수의 각·글 방향은 세계 각으로 그려, 배율·회전·대칭으로 넣은 블록 안에서
    // 화살촉·글이 블록과 함께 줄지 않고 치수선이 돌지 않았다(AutoCAD는 블록 안 객체를 참조 변환째 그린다). m이 단위 행렬이면 그림은 전과 같다
    const W = (p: Vec3) => applyXY(m, p.x, p.y, p.z);
    const line = (p: Vec3, q: Vec3) => {
      const a = W(p);
      const b = W(q);
      this.out.segment(a.x, a.y, b.x, b.y, r.style);
    };
    const kind = e.dimType & 7;
    // 694차: 숫자는 생성기와 같은 치수 문자 한 곳(edit/dim/format.ts `storedDimensionText` — DIMLUNIT·DIMDEC·DIMZIN·DIMPOST·DIMRND·
    // 반지름 R·지름 기호·공차; 값은 저장 측정값(42)처럼 DIMLFAC 몫을 이미 곱한 것, 각도는 라디안). 전에는 toFixed(DIMDEC)라 건축 단위·
    // 뒤붙이를 보지 않아 생성기가 실패한 치수만 다른 꼴이었다
    const kindName = dimKindName(e);
    const label = (value: number, at: Vec3, ang: number) => {
      const s = storedDimensionText(v, kindName, value, e.text).mtext;
      const lay = this.opt.text.layoutMText({ text: s, height: txt, width: 0, attachment: 8, lineSpacingStyle: 1, lineSpacingFactor: 1, style: this.doc.textStyles.get(tableKey(String(v.DIMTXSTY || 'Standard'))) });
      let a = ang;
      if (a > Math.PI / 2 + 1e-9 || a < -Math.PI / 2 - 1e-9) a += Math.PI;
      const c = Math.cos(a);
      const s2 = Math.sin(a);
      this.emitText(lay, affMul(this.planar(m, at.z), [c, s2, -s2, c, at.x, at.y]), r, ctx);
    };
    // 694차: 화살 이름은 생성기와 같은 한 곳(edit/dim/vars.ts `dimArrowNames` — DIMSAH면 DIMBLK1·2), 블록 화살은 부모 객체째(지시선 화살 꼴).
    // 전에는 부모 없이 DIMBLK만 불러 블록 화살 대신 기본 화살을 그렸다
    const [blk1, blk2] = dimArrowNames(v);
    const arrow = (name: string, tip: Vec3, dir: number) => this.arrowAt(name, tip, dir, asz, r, ctx, e, m);
    if (kind === 0 || kind === 1) {
      const p1 = e.defPoint2;
      const p2 = e.defPoint3;
      const d = e.defPoint;
      let ang = kind === 0 ? e.rotation : Math.atan2(p2.y - p1.y, p2.x - p1.x);
      const ux = Math.cos(ang);
      const uy = Math.sin(ang);
      // 치수선: d를 지나고 방향 ang
      const proj = (p: Vec3): Vec3 => {
        const t = (p.x - d.x) * ux + (p.y - d.y) * uy;
        return { x: d.x + ux * t, y: d.y + uy * t, z: d.z };
      };
      const a = proj(p1);
      const bb = proj(p2);
      line(p1, a);
      line(p2, bb);
      line(a, bb);
      const dir = Math.atan2(bb.y - a.y, bb.x - a.x);
      arrow(blk1, a, dir + Math.PI);
      arrow(blk2, bb, dir);
      // 저장 측정값(42)에는 DIMLFAC 몫이 이미 들어 있다(145차 — AutoCAD가 그렇게 적는다). 없으면 잰 값에 곱한다:
      // 음수 DIMLFAC는 도면 공간에서만 그 크기를, 모형 공간 치수에서는 1(도움말 DIMLFAC — 이전에는 음수 값을 그렸다)
      const value = Number.isFinite(e.measurement) ? e.measurement : Math.hypot(bb.x - a.x, bb.y - a.y) * linearFactor(this.doc, v.DIMLFAC, e);
      const mid = { x: (a.x + bb.x) / 2, y: (a.y + bb.y) / 2 };
      const off = txt * 0.6;
      ang = dir;
      label(value, { x: mid.x - Math.sin(ang) * off, y: mid.y + Math.cos(ang) * off, z: d.z }, ang);
      return;
    }
    if (kind === 3 || kind === 4) {
      // 반지름(4)은 중심(10)에서, 지름(3)은 한쪽 지름 점(10)에서 다른 쪽 점(15)까지
      const q = e.defPoint4;
      const from = e.defPoint;
      line(from, q);
      const dir = Math.atan2(q.y - from.y, q.x - from.x);
      // 끝 고르기는 생성기 edit/dim/radial.ts와 같음: 원호 쪽 화살 DIMBLK2(없으면 DIMBLK1), 지름의 먼 쪽 DIMBLK1
      arrow(blk2 || blk1, q, dir);
      if (kind === 3) arrow(blk1, from, dir + Math.PI);
      const value = Number.isFinite(e.measurement) ? e.measurement : Math.hypot(q.x - from.x, q.y - from.y);
      label(value, e.textMid, dir);
      return;
    }
    // 그 밖: 정의점 사이 선과 문자(각도는 라디안 그대로 — 치수 문자 한 곳이 DIMAUNIT·DIMADEC 꼴로 바꿈)
    label(Number.isFinite(e.measurement) ? e.measurement : 0, e.textMid, 0);
  }

  /**
   * 화살촉: 도면의 블록이 있으면 블록, 없으면 기본 모양.
   * xf가 있으면 끝점·방향·크기는 블록 좌표이고 xf(참조 행렬)를 곱해 그린다(530차 — 블록 안 지시선 화살촉이 참조 배율·대칭·회전을 따름).
   */
  private arrowAt(name: string, tip: { x: number; y: number; z?: number }, dir: number, size: number, r: Resolved, ctx: Ctx, parent?: Entity, xf?: Mat): void {
    if (!(size > 0)) return;
    // 이름 또는 블록 레코드 핸들(치수 변수 341~344는 핸들이다)
    const blk = name ? (this.blockNamed(name) ?? (/^[0-9A-F]+$/i.test(name) ? this.blockByRecord.get(normalizeHandle(name)) : undefined)) : undefined;
    if (blk) name = blk.name;
    const c = Math.cos(dir) * size;
    const s = Math.sin(dir) * size;
    const tz = tip.z ?? 0;
    if (blk && blk.entities.length && parent) {
      const m = multiply(Float64Array.of(c, -s, 0, tip.x, s, c, 0, tip.y, 0, 0, size, tz), translation(-blk.basePoint.x, -blk.basePoint.y, -blk.basePoint.z));
      this.blockContents(blk, parent, xf ? multiply(xf, m) : m, ctx);
      return;
    }
    const shape = builtinArrow(name) ?? builtinArrow('')!;
    const X = xf
      ? (x: number, y: number) => {
          const lx = tip.x + c * x - s * y;
          const ly = tip.y + s * x + c * y;
          return [xf[0]! * lx + xf[1]! * ly + xf[2]! * tz + xf[3]!, xf[4]! * lx + xf[5]! * ly + xf[6]! * tz + xf[7]!] as const;
        }
      : (x: number, y: number) => [tip.x + c * x - s * y, tip.y + s * x + c * y] as const;
    for (const l of shape.lines) {
      const pts: number[] = [];
      for (let i = 0; i < l.length; i += 2) pts.push(...X(l[i]!, l[i + 1]!));
      this.out.polyline(pts, false, r.style);
    }
    for (const f of shape.fills) {
      if (!this.fill) {
        // 채우기를 끄면 채운 화살촉은 바깥 윤곽만
        const pts: number[] = [];
        for (let i = 0; i + 1 < f.length; i += 2) pts.push(...X(f[i]!, f[i + 1]!));
        const e = boundaryEdges(pts);
        for (let i = 0; i + 3 < e.length; i += 4) this.out.segment(e[i]!, e[i + 1]!, e[i + 2]!, e[i + 3]!, r.style);
        continue;
      }
      for (let i = 0; i + 5 < f.length; i += 6) {
        const a = X(f[i]!, f[i + 1]!);
        const b = X(f[i + 2]!, f[i + 3]!);
        const d = X(f[i + 4]!, f[i + 5]!);
        this.out.triangle(a[0], a[1], b[0], b[1], d[0], d[1], r.style);
      }
    }
  }

  private leader(e: LeaderEntity, ctx: Ctx): void {
    const r = this.resolve(e, ctx);
    const v = this.dimVars(e.dimStyle, e.overrides, { subtype: 'LEADER' });
    const nv = (e.verts.length / 3) | 0;
    if (nv < 2) return;
    let pts3: number[];
    if (e.pathType === 1 && nv > 2) {
      const fit: FitWork = { n: 0 };
      const s = interpolateFitPoints(leaderVertices(e), undefined, undefined, fit);
      this.countFit(fit);
      pts3 = nurbsPoints(s.degree, s.knots, s.ctrl, undefined, this.localTol(ctx.m), this.focusIn(ctx.m));
    } else pts3 = Array.from(e.verts.subarray(0, nv * 3));
    const pts = this.xf3(ctx.m, pts3);
    let color = e.color;
    if (e.overrides && e.overrides[176] !== undefined) color = { aci: Number(e.overrides[176]) };
    const rr = color !== e.color ? { ...r, style: this.styleWithColor(r, color, ctx) } : r;
    this.stroke(pts, false, rr, ctx);
    if (e.arrowHead) {
      const scale = num(v.DIMSCALE, 1) || 1;
      const asz = num(v.DIMASZ, 2.5) * scale;
      // 화살촉은 블록 좌표(지시선 꼭짓점 pts3와 같은 좌표)에서 만들고 참조 행렬을 곱한다(530차): 세계 좌표에서 DIMASZ 크기로 그리면
      // 배율 0.5·1e-7·축마다 다른 배율로 넣은 블록 안 화살촉이 블록과 함께 줄지 않았다(AutoCAD는 블록 안 객체를 참조 변환째 그린다)
      const dx = pts3[0]! - pts3[3]!;
      const dy = pts3[1]! - pts3[4]!;
      const dir = Math.atan2(dy, dx);
      const seg = Math.hypot(dx, dy);
      // DIMLDRBLK가 비어 있으면 DIMBLK가 아니라 닫고 채운 화살촉이다.
      // 길이 0 판정은 블록 단위로(529차): 세계 길이 1e-9는 아주 작은 배율(1e-7) 블록 참조 안 짧은 지시선의 화살촉을 말없이 뺐다
      if (seg > asz * 2 || seg > 1e-9) this.arrowAt(String(v.DIMLDRBLK || ''), { x: pts3[0]!, y: pts3[1]!, z: pts3[2]! }, dir, asz, rr, ctx, e, ctx.m);
    }
  }

  private ltNames?: Map<string, string>;

  /** 선종류 핸들 → 이름. 다중 지시선마다 선종류 표를 훑으면 다중 지시선 수 × 선종류 수다(같은 핸들이 여럿이면 예전처럼 표의 뒤쪽) */
  private linetypeNames(): Map<string, string> {
    if (!this.ltNames) {
      this.ltNames = new Map();
      for (const lt of this.doc.linetypes.values()) this.ltNames.set(lt.handle, lt.name);
    }
    return this.ltNames;
  }

  private mleader(e: MLeaderEntity, ctx: Ctx): void {
    const r = this.resolve(e, ctx);
    const c = e.context;
    const lineStyle = this.styleWithColor(r, e.leaderLineColor.aci === 0 && e.leaderLineColor.rgb === undefined ? null : e.leaderLineColor, ctx);
    const rl: Resolved = { ...r, style: lineStyle };
    if (e.leaderLineTypeHandle) {
      const name = this.linetypeNames().get(e.leaderLineTypeHandle);
      if (name !== undefined) rl.linetype = name;
    }
    const arrowSize = (c.arrowSize || e.arrowSize) * 1;
    const arrowName = e.arrowHeadHandle ? (this.blockByRecord.get(e.arrowHeadHandle)?.name ?? '') : '';
    const m = ctx.m;
    if (e.leaderLineType !== 0) {
      for (const ld of c.leaders) {
        for (const ln of ld.lines) {
          const v3 = [...ln.vertices];
          if (ld.lastLeaderPoint && (ld.hasLastPoint || true)) v3.push(ld.lastLeaderPoint);
          if (v3.length < 2) continue;
          let pts3: number[];
          if (e.leaderLineType === 2 && v3.length > 2) {
            const fit: FitWork = { n: 0 };
            const s = interpolateFitPoints(v3, undefined, undefined, fit);
            this.countFit(fit);
            pts3 = nurbsPoints(s.degree, s.knots, s.ctrl, undefined, this.localTol(m), this.focusIn(m));
          } else pts3 = v3.flatMap((p) => [p.x, p.y, p.z]);
          const pts = this.xf3(m, pts3);
          const lnStyle = ln.color && !(ln.color.aci === 0 && ln.color.rgb === undefined) ? { ...rl, style: this.styleWithColor(r, ln.color, ctx) } : rl;
          // 직선 지시선의 끊기(DIMBREAK)는 그 사이를 비운다. 화살촉 방향은 원래 선에서 구한다
          if (e.leaderLineType !== 2 && ln.breaks?.length)
            for (const run of breakRuns(v3, ln.breaks)) this.stroke(this.xf3(m, run.flatMap((p) => [p.x, p.y, p.z])), false, lnStyle, ctx);
          else this.stroke(pts, false, lnStyle, ctx);
          // 화살촉은 블록 좌표(지시선 꼭짓점 pts3와 같은 좌표)에서 만들고 참조 행렬을 곱한다(531차 — 530차 지시선 길): 세계 좌표에서
          // 문맥 크기로 그리면 배율 0.5·1e-7·축마다 다른 배율·대칭으로 넣은 블록 안 화살촉이 블록과 함께 줄거나 뒤집히지 않았다.
          // 크기(문맥 140)는 만들 때 이미 주석 축척을 곱한 값이라(app/annotate.ts) 참조 행렬만 곱한다
          const dir = Math.atan2(pts3[1]! - pts3[4]!, pts3[0]! - pts3[3]!);
          this.arrowAt(arrowName, { x: pts3[0]!, y: pts3[1]!, z: pts3[2]! }, dir, arrowSize, lnStyle, ctx, e, m);
        }
        if (e.dogleg && ld.hasDogleg !== false && ld.lastLeaderPoint && ld.doglegVector && ld.doglegLength > 0) {
          const a = applyXY(m, ld.lastLeaderPoint.x, ld.lastLeaderPoint.y, ld.lastLeaderPoint.z);
          const dv = ld.doglegVector;
          const L = ld.doglegLength;
          const b = applyXY(m, ld.lastLeaderPoint.x + dv.x * L, ld.lastLeaderPoint.y + dv.y * L, ld.lastLeaderPoint.z + dv.z * L);
          this.out.segment(a.x, a.y, b.x, b.y, rl.style);
        }
      }
    }
    if (c.text && (e.contentType === 2 || c.text.text)) {
      const t = c.text;
      const st = (t.styleHandle && this.styleByHandle.get(t.styleHandle)) || (e.textStyleHandle && this.styleByHandle.get(e.textStyleHandle)) || undefined;
      // 171 = 위 왼쪽·가운데·오른쪽 부착(문자 위치가 그 점)
      const att = t.attachment >= 1 && t.attachment <= 3 ? t.attachment : 1;
      const lay = this.opt.text.layoutMText({ text: t.text, height: c.textHeight, width: t.width, attachment: att, lineSpacingStyle: t.lineSpacingStyle, lineSpacingFactor: t.lineSpacingFactor, style: st });
      const d = t.direction;
      const l = Math.hypot(d.x, d.y) || 1;
      const ux = d.x / l;
      const uy = d.y / l;
      const p = applyXY(m, t.location.x, t.location.y, t.location.z);
      const dd = applyDir(m, ux, uy, 0);
      const ndd = applyDir(m, -uy, ux, 0);
      const world: Affine = [dd.x, dd.y, ndd.x, ndd.y, p.x, p.y];
      const textColor = t.color && !(t.color.aci === 0 && t.color.rgb === undefined) ? t.color : e.textColor;
      const rt = textColor && !(textColor.aci === 0 && textColor.rgb === undefined) ? { ...r, style: this.styleWithColor(r, textColor, ctx) } : r;
      this.emitText(lay, world, rt, ctx);
      if (e.textFrame) {
        const g = c.landingGap || 0;
        const box = [lay.minX - g, lay.minY - g, lay.maxX + g, lay.minY - g, lay.maxX + g, lay.maxY + g, lay.minX - g, lay.maxY + g];
        const q: number[] = [];
        for (let i = 0; i < 8; i += 2) q.push(world[0] * box[i]! + world[2] * box[i + 1]! + world[4], world[1] * box[i]! + world[3] * box[i + 1]! + world[5]);
        this.out.polyline(q, true, rt.style);
      }
    }
    if (c.block && (e.contentType === 1 || c.block.blockHandle)) {
      const bd = c.block;
      const blk = (bd.blockHandle && this.blockByRecord.get(bd.blockHandle)) || (e.blockHandle && this.blockByRecord.get(e.blockHandle)) || undefined;
      if (blk && !ctx.chain.includes(tableKey(blk.name))) {
        const local = multiply(translation(bd.location.x, bd.location.y, bd.location.z), multiply(rotationZ(bd.rotation), scaling(bd.scale.x || 1, bd.scale.y || 1, bd.scale.z || 1)));
        const mm = multiply(withOcs(m, bd.normal), multiply(local, translation(-blk.basePoint.x, -blk.basePoint.y, -blk.basePoint.z)));
        const bc = bd.color.aci === 0 && bd.color.rgb === undefined ? null : bd.color;
        const parent = bc ? ({ ...e, color: bc } as Entity) : e;
        this.blockContents(blk, parent, mm, ctx);
        this.mleaderAttributes(e, blk, parent, mm, ctx);
      }
    }
  }

  // -------------------------------------------------------------------------

  /**
   * 블록 내용 다중 지시선의 속성 값(풍선 번호 등): 블록의 ATTDEF(핸들로 찾는다) 자리·스타일에 지시선이 가진 값을 그린다.
   * 상수 속성은 블록 내용이 이미 그렸다. 블록 안 ATTDEF 자체는 그리지 않는다(inBlock).
   */
  private mleaderAttributes(e: MLeaderEntity, blk: BlockDef, parent: Entity, mm: Mat, ctx: Ctx): void {
    const atts = e.blockAttributes ?? [];
    if (!atts.length) return;
    const r = this.resolve(parent, ctx);
    const child = this.childCtx(parent, ctx, r, mm);
    child.chain = [...ctx.chain, tableKey(blk.name)];
    for (const a of atts) {
      const want = normalizeHandle(a.attdefHandle ?? '');
      const def = blk.entities.find((x) => x.type === 'ATTDEF' && normalizeHandle(x.handle) === want) as AttribEntity | undefined;
      if (!def || def.attFlags & 2) continue;
      const mt = (def as { mtext?: Extract<Entity, { type: 'MTEXT' }> }).mtext;
      const att = { ...def, type: 'ATTRIB', text: a.text, ...(mt ? { mtext: { ...mt, text: a.text } } : {}) } as unknown as AttribEntity;
      this.text(att as unknown as TextEntity, child);
    }
  }

  private hatch(e: HatchEntity, ctx: Ctx): void {
    const r = this.resolve(e, ctx);
    const m = this.ocsM(ctx, e.extrusion);
    const tol = this.localTol(m);
    const fit: FitWork = { n: 0 };
    const outOfSpec = { n: 0 };
    const rings = hatchRings(e, tol, fit, outOfSpec, this.focusIn(m));
    this.countFit(fit);
    // 524차: 경계 변 값이 규격 밖이면(호 반지름·타원 축비·스플라인 차수 — badHatchEdge) 고리가 중심·장축 건너편이나 조정점 꺾은선으로 바뀌어
    // 해치가 다른 모양으로 칠해지거나 넓이 0 고리로 경고 없이 사라졌다. 섬 경로 하나만 깨져도 구멍이 달라지므로 해치째 그리지 않고
    // 객체 원·호·타원(522차)·스플라인(523차)처럼 entity.failed로 센다
    if (outOfSpec.n) {
      this.warnInc('entity.failed');
      return;
    }
    if (!rings.length) return;
    // 520차: 경계 값이 유한하지 않으면(NaN·무한 — DWG·이진 DXF 날값) 삼각분할·무늬 자르기가 그 점을 말없이 버려 단색·무늬 해치가 경고 없이
    // 사라지거나 구멍이 메워진(바깥 고리가 깨지면 구멍 자리만 칠한) 다른 모양이 됐다. 다른 객체처럼(497차) 그 고리를 선으로 넘겨 표시 목록이
    // 유한하지 않은 변을 버리고 객체 마감(dropIfBeyond)이 해치째 빼며 entity.failed로 세게 한다
    const bad = rings.find((l) => !l.every(Number.isFinite));
    if (bad) {
      this.out.polyline(this.xf(m, bad, e.elevation), true, r.style);
      return;
    }
    let verts = 0;
    for (const l of rings) verts += l.length >> 1;
    // 섬 감지 스타일(바깥만·무시, 95차): 채우기·무늬는 고른 고리로, 경계 윤곽(채우기를 끔·한도에 걸림·MPOLYGON 테두리)은 모든 경로로 그린다.
    // 고르느라 든 포함 관계 일은 채우기 삼각분할의 일처럼 센다(조각 하나 = 일 32)
    // 고리가 서로 걸치면 깊이로 고를 수 없으므로 모든 고리를 넘기고 품은 고리 수로 칠한다(753차 — 넓이와 같은 규칙, hatchcover.ts)
    const crossed = ringsCross(rings, 2 * tol) ? e.hatchStyle : undefined;
    const nest = { n: 0 };
    const loops = crossed === undefined ? islandLoops(rings, e.hatchStyle, nest) : rings;
    this.prepWork += verts + Math.floor(nest.n / 32);
    const z = e.elevation;
    // 채우기를 끄면(FILLMODE 0) 해치·그라데이션·MPOLYGON은 경계 윤곽만
    if (!this.fill) {
      for (const l of rings) this.out.polyline(this.xf(m, openRing(l), z), true, r.style);
      return;
    }
    if (e.gradient) {
      this.gradient(e, loops, rings, m, z, r, ctx, verts, crossed);
      return;
    }
    if (e.solid || e.type === 'MPOLYGON') {
      const outlined = e.type === 'MPOLYGON' && !e.solid;
      if (outlined) {
        for (const l of rings) this.out.polyline(this.xf(m, l, z), true, r.style);
        if (!e.fillColor) return;
      }
      // 삼각분할은 정점 하나에 조각 몇 개 그리는 시간이 든다
      this.prepWork += verts * 4;
      const tris = this.fillTriangles(loops, rings, verts, m, z, r, outlined, crossed);
      if (!tris) return;
      const style = e.type === 'MPOLYGON' && e.fillColor ? this.styleWithColor(r, e.fillColor, ctx) : r.style;
      this.out.triangles(this.xf(m, tris, z), style);
      return;
    }
    let lines = e.patternLines;
    if (!lines.length) lines = userPattern(e);
    const limit = this.opt.hatchLineLimit ?? HATCH_LINE_LIMIT;
    // 확대해 보이는 영역만 다시 그릴 때(세부 장면)는 그 영역 안의 무늬만
    let fillLoops = loops;
    const region = this.opt.hatchRegion;
    const box = region && this.localBox(m, region);
    if (box) {
      fillLoops = clipLoopsToRect(loops, box);
      if (!fillLoops.length) return;
    }
    // 장면이 이미 한도를 넘었으면 무늬를 펼치지 않는다(확대하면 세부 장면이 보이는 곳만 다시 그린다)
    const spent = this.piecesSpent();
    const work: DashWork = { n: 0 };
    // 해치 하나가 장면에 남은 일과 꼬리를 넘으면 멈춘다: 한도 근처의 해치는 예전처럼 마저 그리고, 무늬 선 수 × 변 수가 아주 큰 해치가 몇 초씩 돌지 않게
    const budget = () => this.sceneLimit - this.out.effort + SCENE_BLOCK_TAIL;
    let segs = spent ? null : patternSegments(lines, fillLoops, limit, work, budget(), crossed);
    if (!segs) {
      // 너무 촘촘하면(멀리서 보거나 아주 넓은 해치) 경계와 성긴 무늬로. 확대하면 세부 장면이 원래 간격으로 다시 그린다
      this.warnInc('hatch.pattern_truncated');
      for (const l of rings) this.out.polyline(this.xf(m, openRing(l), z), true, r.style);
      if (spent) return;
      // 실패한 패스의 일도 장면 일이다(최상위 해치도 문서 전체로 묶는다). 장면 일이 다 되면 더 넓히지 않는다
      for (let f = 2; f <= 4096 && !segs; f *= 2) {
        this.out.addWork(work.n);
        work.n = 0;
        if (this.piecesSpent()) break;
        segs = patternSegments(spreadPattern(lines, f), fillLoops, limit, work, budget(), crossed);
      }
    }
    if (work.limited) this.warnInc('linetype.dash_limited');
    const before = this.out.effort;
    if (segs) {
      const w = this.xf(m, segs, z);
      for (let i = 0; i + 3 < w.length; i += 4) this.out.segment(w[i]!, w[i + 1]!, w[i + 2]!, w[i + 3]!, r.style);
    }
    this.settleIdle(work.n, before);
  }

  /**
   * 해치 채우기 삼각형. 고리 포함 관계와 삼각분할에 든 일을 세고(포함 판정에서 본 변 32개가 조각 하나 몫),
   * 일이 한도(hatchFillWorkLimit)를 넘으면 경계(rings — 섬 감지 스타일로 고르기 전 모든 경로)만 그리고 null — 고리가 겹겹이 든 해치는 고리 수의 제곱만큼 걸린다
   */
  private fillTriangles(loops: number[][], rings: number[][], verts: number, m: Mat, z: number, r: Resolved, outlined = false, crossed?: number): number[] | null {
    if (crossed !== undefined) {
      // 일이 한도를 넘으면 전처럼 깊이로 고른 고리를 채운다
      const w = { n: 0, limit: hatchFillWorkLimit(verts) };
      const tris = coverTriangles(rings, crossed, w);
      this.prepWork += Math.floor(w.n / 32);
      if (tris) return tris;
      loops = islandLoops(rings, crossed);
    }
    const work: LoopWork = { n: 0, limit: hatchFillWorkLimit(verts) };
    const tris = triangulateLoops(loops, work);
    this.prepWork += Math.floor(work.n / 32);
    if (!work.limited) return tris;
    this.warnInc('hatch.fill_limited');
    if (!outlined) for (const l of rings) this.out.polyline(this.xf(m, openRing(l), z), true, r.style);
    return null;
  }

  /** 그라데이션: 삼각형을 잘게 나눠 색을 단계로 칠한다 */
  private gradient(e: HatchEntity, loops: number[][], rings: number[][], m: Mat, z: number, r: Resolved, ctx: Ctx, verts: number, crossed?: number): void {
    const g = e.gradient!;
    const tris = this.fillTriangles(loops, rings, verts, m, z, r, false, crossed);
    if (!tris) return;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < tris.length; i += 2) {
      minX = Math.min(minX, tris[i]!);
      maxX = Math.max(maxX, tris[i]!);
      minY = Math.min(minY, tris[i + 1]!);
      maxY = Math.max(maxY, tris[i + 1]!);
    }
    const c1 = colorRgb(g.color1);
    const c2 = g.singleColor ? tint(c1, g.tint) : colorRgb(g.color2);
    const name = g.name.toUpperCase();
    const ang = g.angle;
    const ux = Math.cos(ang);
    const uy = Math.sin(ang);
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const rad = Math.hypot(maxX - minX, maxY - minY) / 2 || 1;
    // 방향 범위
    let tMin = Infinity;
    let tMax = -Infinity;
    for (const l of loops)
      for (let i = 0; i < l.length; i += 2) {
        const t = (l[i]! - cx) * ux + (l[i + 1]! - cy) * uy;
        tMin = Math.min(tMin, t);
        tMax = Math.max(tMax, t);
      }
    const span = tMax - tMin || 1;
    const fAt = (x: number, y: number): number => {
      const dx = x - cx;
      const dy = y - cy;
      const t = (dx * ux + dy * uy - tMin) / span;
      switch (name) {
        case 'CYLINDER':
          return 1 - Math.abs(t * 2 - 1);
        case 'INVCYLINDER':
          return Math.abs(t * 2 - 1);
        case 'SPHERICAL':
          return 1 - Math.min(1, Math.hypot(dx, dy) / rad);
        case 'INVSPHERICAL':
          return Math.min(1, Math.hypot(dx, dy) / rad);
        case 'HEMISPHERICAL':
          return 1 - Math.min(1, Math.hypot(dx, dy + rad) / (rad * 2));
        case 'INVHEMISPHERICAL':
          return Math.min(1, Math.hypot(dx, dy + rad) / (rad * 2));
        case 'CURVED':
          return Math.sqrt(Math.max(0, t));
        case 'INVCURVED':
          return 1 - Math.sqrt(Math.max(0, 1 - t));
        default:
          return t;
      }
    };
    const LEVELS = 48;
    const styleFor = new Map<number, number>();
    const levelStyle = (f: number) => {
      const k = Math.max(0, Math.min(LEVELS, Math.round(f * LEVELS)));
      let s = styleFor.get(k);
      if (s === undefined) {
        const t = k / LEVELS;
        const rgb = lerpRgb(c1, c2, t);
        s = this.styleWithColor(r, { aci: 256, rgb }, ctx);
        styleFor.set(k, s);
      }
      return s;
    };
    const maxEdge = Math.max(maxX - minX, maxY - minY) / 24;
    const emit = (x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, depth: number) => {
      const e01 = Math.hypot(x1 - x0, y1 - y0);
      const e12 = Math.hypot(x2 - x1, y2 - y1);
      const e20 = Math.hypot(x0 - x2, y0 - y2);
      const longest = Math.max(e01, e12, e20);
      if (longest > maxEdge && depth < 10) {
        if (longest === e01) {
          const mx = (x0 + x1) / 2;
          const my = (y0 + y1) / 2;
          emit(x0, y0, mx, my, x2, y2, depth + 1);
          emit(mx, my, x1, y1, x2, y2, depth + 1);
        } else if (longest === e12) {
          const mx = (x1 + x2) / 2;
          const my = (y1 + y2) / 2;
          emit(x0, y0, x1, y1, mx, my, depth + 1);
          emit(x0, y0, mx, my, x2, y2, depth + 1);
        } else {
          const mx = (x2 + x0) / 2;
          const my = (y2 + y0) / 2;
          emit(x0, y0, x1, y1, mx, my, depth + 1);
          emit(mx, my, x1, y1, x2, y2, depth + 1);
        }
        return;
      }
      const s = levelStyle(fAt((x0 + x1 + x2) / 3, (y0 + y1 + y2) / 3));
      const q = this.xf(m, [x0, y0, x1, y1, x2, y2], z);
      this.out.triangle(q[0]!, q[1]!, q[2]!, q[3]!, q[4]!, q[5]!, s);
    };
    for (let i = 0; i + 5 < tris.length; i += 6) emit(tris[i]!, tris[i + 1]!, tris[i + 2]!, tris[i + 3]!, tris[i + 4]!, tris[i + 5]!, 0);
  }

  private image(e: Extract<Entity, { type: 'IMAGE' | 'WIPEOUT' }>, ctx: Ctx): void {
    const r = this.resolve(e, ctx);
    // 경계(픽셀 좌표, 원점은 이미지 왼쪽 위이고 y는 아래로. 모서리 = -0.5)
    // 519차: 이미지 경계의 값이 유한하지 않으면(NaN·무한 — 깨진 파일) 자르기를 버리고 전체를 그린다(전에는 테두리의 NaN 선분 탓에
    // 이미지째 빠졌다 — 읽기 경고 image.clip_boundary). WIPEOUT은 경계가 곧 모양이라 그대로 둔다
    let bnd = e.clipBoundary.map((p) => [p.x, p.y]);
    if (!e.clipping || bnd.length < 2 || (e.type === 'IMAGE' && !bnd.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)))) bnd = [
      [-0.5, -0.5],
      [e.imageSize.x - 0.5, -0.5],
      [e.imageSize.x - 0.5, e.imageSize.y - 0.5],
      [-0.5, e.imageSize.y - 0.5],
    ];
    else if (bnd.length === 2) {
      const [a, b] = bnd as [number[], number[]];
      bnd = [
        [a[0]!, a[1]!],
        [b[0]!, a[1]!],
        [b[0]!, b[1]!],
        [a[0]!, b[1]!],
      ];
    }
    // 픽셀 → 월드: insert + (px + 0.5) * u + (H - 0.5 - py) * v (u는 오른쪽, v는 위쪽)
    const u = e.uVector;
    const v = e.vVector;
    const H = e.imageSize.y;
    const pts3: number[] = [];
    for (const [px, py] of bnd) {
      const x = px! + 0.5;
      const y = H - 0.5 - py!;
      pts3.push(e.insert.x + u.x * x + v.x * y, e.insert.y + u.y * x + v.y * y, e.insert.z + u.z * x + v.z * y);
    }
    if (pts3.length >= 6 && pts3[0] === pts3[pts3.length - 3] && pts3[1] === pts3[pts3.length - 2]) pts3.length -= 3;
    const w = this.xf3(ctx.m, pts3);
    if (e.type === 'WIPEOUT') {
      const tris = triangulateLoops([w]);
      this.out.triangles(tris, this.backgroundStyle(r));
      // 테두리: 0 숨김, 1 표시·출력, 2 표시만
      const frame = this.frame('wipeout');
      this.border(w, frame === 2 ? this.noPlotStyle(r.style) : r.style, frame === 1 || frame === 2);
      return;
    }
    const key = imageKey(this.doc, e);
    const have = !!key && !!this.opt.images?.has(key);
    if (have && e.displayFlags & 1) {
      // 연결된 파일: 경계를 픽셀 좌표에서 삼각형으로 나눠 위치·UV를 함께 넣는다
      const px: number[] = [];
      for (const [x, y] of bnd) px.push(x!, y!);
      if (px.length >= 6 && px[0] === px[px.length - 2] && px[1] === px[px.length - 1]) px.length -= 2;
      const sx = e.imageSize.x || 1;
      const sy = e.imageSize.y || 1;
      // 반전 자르기(290): 이미지 전체에서 경계 안을 뺀다. 경계가 이미지 밖으로 나가도 이미지 안만 그린다(765차 — 밖에는 가장자리 화소가 번졌다)
      const all = [-0.5, -0.5, sx - 0.5, -0.5, sx - 0.5, sy - 0.5, -0.5, sy - 0.5];
      const tri = trianglesIn(e.clipping && e.clipInverted ? [holeFrame(all, px), px] : [px], all);
      const out: number[] = [];
      for (let i = 0; i + 1 < tri.length; i += 2) {
        const x = tri[i]! + 0.5;
        const y = H - 0.5 - tri[i + 1]!;
        const q = applyXY(ctx.m, e.insert.x + u.x * x + v.x * y, e.insert.y + u.y * x + v.y * y, e.insert.z + u.z * x + v.z * y);
        out.push(q.x, q.y, x / sx, 1 - y / sy);
      }
      this.out.image(key, out, r.style, { brightness: e.brightness, contrast: e.contrast, fade: e.fade, transparent: (e.displayFlags & 8) !== 0 });
    }
    // 테두리: IMAGEFRAME 0이면 파일이 있을 때 숨기고, 2면 화면에만 보인다
    const frame = this.frame('image');
    this.border(w, have && frame === 2 ? this.noPlotStyle(r.style) : r.style, !have || frame !== 0);
    // 파일이 없으면 대각선으로 자리를 표시한다
    if (!have && w.length >= 8) {
      this.out.segment(w[0]!, w[1]!, w[4]!, w[5]!, r.style);
      this.out.segment(w[2]!, w[3]!, w[6]!, w[7]!, r.style);
    }
  }

  /**
   * 언더레이: 지역 좌표(삽입점 기준, 축척 전, PDF는 1 = 1인치, 페이지 왼쪽 아래가 원점)를 삽입·회전·축척으로 놓는다.
   * PDF 파일이 연결됐으면 페이지 그림을 자르기 경계대로 그리고, 아니면 경계만 그린다.
   */
  private underlay(e: UnderlayEntity, ctx: Ctx): void {
    const r = this.resolve(e, ctx);
    const m = multiply(this.ocsM(ctx, e.extrusion), multiply(translation(e.insert.x, e.insert.y, e.insert.z), multiply(rotationZ(e.rotation), scaling(e.scale.x || 1, e.scale.y || 1, 1))));
    let clip: number[] | null = null;
    if (e.clipBoundary.length >= 2) {
      clip = e.clipBoundary.flatMap((p) => [p.x, p.y]);
      if (clip.length === 4) clip = [clip[0]!, clip[1]!, clip[2]!, clip[1]!, clip[2]!, clip[3]!, clip[0]!, clip[3]!];
      if (clip.length >= 6 && clip[0] === clip[clip.length - 2] && clip[1] === clip[clip.length - 1]) clip.length -= 2;
      // 519차: 값이 유한하지 않은 경계(NaN·무한 — 깨진 파일)도 쓰지 못하는 경계로 버린다(전에는 테두리의 NaN 선분 탓에 언더레이째 빠지거나,
      // $PDFFRAME 0이면 말없이 사라지거나 꼭짓점이 유한하지 않은 그림이 남았다 — 읽기 경고 underlay.clip_boundary)
      if (clip.length < 6 || !clip.every(Number.isFinite)) clip = null;
    }
    const clipOn = !!clip && (e.flags & 1) !== 0;
    const key = e.type === 'PDFUNDERLAY' ? pdfUnderlayKey(this.doc, e) : '';
    const page = key ? this.opt.pdfPages?.get(key) : undefined;
    if (!page) {
      if (clip) this.out.polyline(this.xf(m, clip), true, r.style);
      return;
    }
    const [w, h] = page;
    const rect = [0, 0, w, 0, w, h, 0, h];
    if (e.flags & 2) {
      // 그릴 영역: 자르기 안쪽(또는 반전이면 페이지에서 자르기를 뺀 곳)을 페이지 안으로
      const inverted = clipOn && (e.flags & 16) !== 0;
      const tris = clipOn ? trianglesIn(inverted ? [holeFrame(rect, clip!), clip!] : [clip!], rect) : [0, 0, w, 0, w, h, 0, 0, w, h, 0, h];
      const out: number[] = [];
      for (let i = 0; i + 1 < tris.length; i += 2) {
        const x = tris[i]!;
        const y = tris[i + 1]!;
        const q = applyXY(m, x, y, 0);
        out.push(q.x, q.y, x / w, 1 - y / h);
      }
      this.out.image(key, out, r.style, { brightness: 50, contrast: 50, fade: Math.max(0, Math.min(80, e.fade || 0)), transparent: true, mono: (e.flags & 4) !== 0, adjust: (e.flags & 8) !== 0 });
    }
    // 테두리: $PDFFRAME 0이면 숨긴다(기본 1)
    this.border(this.xf(m, clipOn ? clip! : rect), r.style, this.doc.header.get('$PDFFRAME') !== 0);
  }

  private mline(e: MLineEntity, ctx: Ctx): void {
    const r = this.resolve(e, ctx);
    const st = (e.styleHandle && this.mlineStyles.get(e.styleHandle)) || this.mlineStyles.get('NAME:' + tableKey(e.styleName));
    if (e.vertices.length < 2) return;
    // 요소 선(끊기 반영)·마구리·연결부·채우기는 편집 명령과 같은 계산을 쓴다
    const d = mlineDrawing(e, st ?? null);
    const z = e.vertices[0]!.position.z;
    const W = (pl: readonly Vec2[]): number[] => {
      const out: number[] = [];
      for (const p of pl) {
        const q = applyXY(ctx.m, p.x, p.y, z);
        out.push(q.x, q.y);
      }
      return out;
    };
    d.elements.forEach((pls, k) => {
      const se = st?.elements[k];
      let er = r;
      if (se) {
        const color = se.color.aci === 256 && se.color.rgb === undefined ? e.color : se.color.aci === 0 && se.color.rgb === undefined ? e.color : se.color;
        er = this.resolve({ layer: e.layer, color, linetype: se.linetype.toUpperCase() === 'BYLAYER' ? e.linetype : se.linetype, lineweight: e.lineweight, ltscale: e.ltscale, transparency: e.transparency }, ctx);
      }
      for (const pl of pls) this.stroke(W(pl), false, er, ctx);
    });
    for (const pl of [...d.caps, ...d.joints]) this.stroke(W(pl), false, r, ctx);
    if (st && d.fill.length && this.fill) this.out.triangles(triangulateLoops(d.fill.map(W)), this.styleWithColor(r, st.fillColor, ctx));
  }
}

/**
 * 폭 있는 호 세그먼트(정점 자리 a → b)의 끝(at)에서 왼쪽·오른쪽 가장자리 점 [왼x, 왼y, 오x, 오y](로컬): 폭은 호의 접선에 수직이다.
 * 전에는 그 끝에서 첫 화면 현에 수직으로 잘라, 접하는 두 호의 바깥이 벌어졌다(도넛의 양쪽에 쐐기꼴 틈 — 756차). 곧은 세그먼트는 null
 */
function arcEdge(xyb: ArrayLike<number>, a: number, b: number, at: number, width: number): [number, number, number, number] | null {
  const bulge = xyb[a + 2]!;
  const dx = xyb[b]! - xyb[a]!;
  const dy = xyb[b + 1]! - xyb[a + 1]!;
  if (!bulge || !(dx || dy)) return null;
  const t = Math.atan2(dy, dx) + (at === a ? -2 : 2) * Math.atan(bulge);
  const x = (-Math.sin(t) * width) / 2;
  const y = (Math.cos(t) * width) / 2;
  return [xyb[at]! + x, xyb[at + 1]! + y, xyb[at]! - x, xyb[at + 1]! - y];
}

/** 호 위의 점 (x, y)에서 호를 가로지르는 폭의 왼쪽·오른쪽 끝 [왼x, 왼y, 오x, 오y]. 호가 아니면 null(대시 끝을 화면 현이 아니라 호의 접선에 수직으로 — 757차) */
function radialEdge(arc: { cx: number; cy: number; sweep: number } | null, x: number, y: number, width: number): [number, number, number, number] | null {
  if (!arc) return null;
  const l = Math.hypot(x - arc.cx, y - arc.cy) || 1;
  // 진행 방향의 왼쪽은 시계 반대 방향 호에서 중심 쪽
  const h = ((arc.sweep > 0 ? -1 : 1) * width) / 2 / l;
  const dx = (x - arc.cx) * h;
  const dy = (y - arc.cy) * h;
  return [x + dx, y + dy, x - dx, y - dy];
}

function num(v: unknown, d: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : d;
}

function colorRgb(c: CadColor): number {
  if (c.rgb !== undefined) return c.rgb;
  return ACI_RGB[c.aci & 255] ?? 0xffffff;
}

function tint(rgb: number, t: number): number {
  // 한 가지 색 그라데이션: 0 = 어둡게(검정), 1 = 밝게(흰색)
  const target = t >= 0.5 ? 0xffffff : 0x000000;
  const k = Math.abs(t - 0.5) * 2;
  return lerpRgb(rgb, target, k);
}

function lerpRgb(a: number, b: number, t: number): number {
  const r = Math.round(((a >> 16) & 255) * (1 - t) + ((b >> 16) & 255) * t);
  const g = Math.round(((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t);
  const bl = Math.round((a & 255) * (1 - t) + (b & 255) * t);
  return (r << 16) | (g << 8) | bl;
}

/** 문서의 한 공간을 표시 목록으로 */
/** 래스터 이미지 파일 열쇠: IMAGEDEF 파일 이름의 마지막 부분(소문자) */
export function imageKey(doc: CadDocument, e: { imageDef?: string }): string {
  const d = e.imageDef ? doc.objects.get(e.imageDef) : undefined;
  const f = d && d.type === 'IMAGEDEF' ? (d as { fileName: string }).fileName : '';
  return f ? f.replace(/^.*[\\/]/, '').toLowerCase() : '';
}

/**
 * 반전 자르기의 바깥 고리: 네모 rect를 경계 clip까지 덮게 넓힌다. 구멍이 바깥 고리를 넘으면 삼각형으로 나누지 못해, 쪽 밖으로 나간 경계로
 * 반전해 자르면 그림이 통째로 사라지거나 엉뚱한 곳이 비었다(765차). 네모 밖은 trianglesIn이 다시 잘라 낸다
 */
function holeFrame(rect: readonly number[], clip: readonly number[]): number[] {
  let [x0, y0, x1, y1] = [rect[0]!, rect[1]!, rect[4]!, rect[5]!];
  for (let i = 0; i + 1 < clip.length; i += 2) {
    x0 = Math.min(x0, clip[i]!);
    x1 = Math.max(x1, clip[i]!);
    y0 = Math.min(y0, clip[i + 1]!);
    y1 = Math.max(y1, clip[i + 1]!);
  }
  const pad = Math.max(x1 - x0, y1 - y0) * 0.01;
  return [x0 - pad, y0 - pad, x1 + pad, y0 - pad, x1 + pad, y1 + pad, x0 - pad, y1 + pad];
}

/** 고리들을 채운 삼각형에서 네모 rect(반시계) 안쪽만 */
function trianglesIn(loops: number[][], rect: number[]): number[] {
  const tris = triangulateLoops(loops);
  const out: number[] = [];
  for (let i = 0; i + 5 < tris.length; i += 6) {
    const [ax, ay, bx, by, cx, cy] = tris.slice(i, i + 6) as [number, number, number, number, number, number];
    // 반시계로
    const ccw = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax) >= 0;
    const poly = clipConvex(ccw ? [ax, ay, bx, by, cx, cy] : [ax, ay, cx, cy, bx, by], rect);
    for (let k = 2; k * 2 + 1 < poly.length; k++) for (const j of [0, k - 1, k]) out.push(poly[j * 2]!, poly[j * 2 + 1]!);
  }
  return out;
}

/**
 * PDF 언더레이 열쇠: 'pdf:' + 정의 파일 이름의 마지막 부분(소문자) + '#' + 페이지 번호. 참조가 PDF 도면층을 끄면(`layerOff` — 702차) 끝에
 * '!' + 끈 식별자(차례대로, 쉼표) — 그 참조만 그 그림을 쓴다(AutoCAD는 참조마다 — Underlay Layers 「Reference Name」)
 */
export function pdfUnderlayKey(doc: CadDocument, e: { definition?: string; layerOff?: readonly string[] }): string {
  const d = e.definition ? doc.objects.get(e.definition) : undefined;
  if (!d || d.type !== 'PDFDEFINITION') return '';
  const def = d as UnderlayDefObject;
  const f = def.fileName.replace(/^.*[\\/]/, '').toLowerCase();
  if (!f) return '';
  const base = `pdf:${f}#${pdfPageNumber(def.name)}`;
  return e.layerOff ? `${base}!${[...e.layerOff].sort().join(',')}` : base;
}

/** PDF 그림 열쇠가 끈 도면층 식별자(재지정 없는 열쇠면 undefined — PDF 기본 표시) */
export function pdfKeyHidden(key: string): Set<string> | undefined {
  const m = /#\d+!([^#]*)$/.exec(key);
  return m ? new Set(m[1] ? m[1].split(',') : []) : undefined;
}

/** 정의 이름(페이지 번호 문자열) → 1부터 세는 페이지 번호 */
export function pdfPageNumber(name: string): number {
  const n = Number.parseInt(name, 10);
  return Number.isFinite(n) && n >= 1 ? n : 1;
}

/** 공간의 범위 대각선(머리말 $EXTMIN·$EXTMAX, 없으면 1000) */
export function spaceExtentSize(doc: CadDocument, blockName: string): number {
  const model = tableKey(blockName) === '*MODEL_SPACE';
  const mn = doc.header.get(model ? '$EXTMIN' : '$PEXTMIN');
  const mx = doc.header.get(model ? '$EXTMAX' : '$PEXTMAX');
  let diag = 0;
  if (mn && mx && typeof mn === 'object' && typeof mx === 'object') {
    diag = Math.hypot(mx.x - mn.x, mx.y - mn.y);
    if (!(diag > 0 && diag < 1e15)) diag = 0;
  }
  return diag || 1000;
}

/** 기본 장면의 곡선 정밀도(도면 단위) */
export function spaceTolerance(doc: CadDocument, blockName: string): number {
  return spaceExtentSize(doc, blockName) * 2e-5;
}

export function buildSpace(doc: CadDocument, blockName: string, opt: BuildOptions): SpaceScene {
  return new SceneBuilder(doc, opt).build(blockName);
}


/**
 * 블록 참조 배치 행렬 칸의 상한: 2^64 = Float32 최댓값의 제곱근(배치 칸과 블록 안 좌표가 둘 다 이 안이면 곱이 Float32 안 — SKP와 같은 상한).
 * 494차부터 최상위 객체 범위의 상한으로도 쓴다(closeEntity — 지도 좌표 1E7·큰 도면 4E9보다 훨씬 크고 나올 수 없는 1E300보다 훨씬 작다)
 */
const PLACEMENT_MAX = 2 ** 64;

/**
 * 496차: 배치 뷰포트가 그릴 수 있는 값인지 — 종이 틀(중심·폭·높이)과 모형 보기(보기 중심·보기 대상·보기 높이, 배율 = 높이 / 보기 높이)가
 * 모두 유한하고 |값| ≤ PLACEMENT_MAX. 보기 변환은 표시 목록 밖(화면 drawViewport·내보내기·스냅)에서 쓰여 객체 상자 길(494차)이 보지 못했다 —
 * ±1E300이면 화면 좌표가 무한이 되거나 모형이 한 점으로 줄었다. 틀(이 파일)과 화면 길(app/scene.ts layoutViewports)이 함께 쓴다.
 * 보기 높이 0 이하(읽기 기본값 0 등)의 배율은 셈하지 않는다 — 전과 같이 화면 길이 따로 거른다
 */
export function viewportOk(v: Extract<Entity, { type: 'VIEWPORT' }>): boolean {
  const k = v.viewHeight > 0 ? v.height / v.viewHeight : 0;
  const vals = [v.center.x, v.center.y, v.width, v.height, v.viewCenter.x, v.viewCenter.y, v.viewTarget.x, v.viewTarget.y, v.viewHeight, k];
  for (const x of vals) if (!(Math.abs(x) <= PLACEMENT_MAX)) return false;
  return true;
}

/**
 * 493차: 블록 참조 한 칸의 배치 행렬(4×4, 행 우선) 가운데 화면에 쓰는 x'·y' 두 줄(8칸)이 그릴 수 있는 값인지 — 모두 유한하고 |값| ≤ PLACEMENT_MAX.
 * 깨진 배율·삽입점·블록 기준점·MINSERT 간격이 유한하지만 나올 수 없는 값(±1E300)이면 펼친 좌표가 화면 Float32에서 무한이 되고 범위가 1E300까지 커져
 * 줌 맞춤이 멀쩡한 객체까지 한 점으로 만들었다 — 경고 없이. z 줄은 2D 화면에 쓰지 않아 보지 않는다
 */
function placementOk(m: Mat): boolean {
  for (let i = 0; i < 8; i++) if (!(Math.abs(m[i]!) <= PLACEMENT_MAX)) return false;
  return true;
}

/** 2D 아핀 부분([a, b, c, d, e, f] — x' = a x + c y + e)의 역. 4×4 행렬 m에서 */
function invert2d(m: Mat): [number, number, number, number, number, number] | null {
  const a = m[0]!;
  const c = m[1]!;
  const e = m[3]!;
  const b = m[4]!;
  const d = m[5]!;
  const f = m[7]!;
  const det = a * d - b * c;
  if (Math.abs(det) < 1e-300) return null;
  const ia = d / det;
  const ib = -b / det;
  const ic = -c / det;
  const id = a / det;
  return [ia, ib, ic, id, -(ia * e + ic * f), -(ib * e + id * f)];
}
