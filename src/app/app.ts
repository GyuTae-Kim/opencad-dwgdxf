/**
 * 앱 컨트롤러: 문서·화면·명령·선택·스냅을 묶는다.
 * 직접 조작 입력(AutoCAD 2026 기본 설정과 같게): 동적 입력 칸·상대 좌표(dyninput.ts), 객체 스냅 재지정(osnap-override.ts),
 * 연장선·평행 획득(snap.ts), 선택한 객체 끌어 옮기기(dragmove.ts), 올가미(lasso.ts), 오른쪽 클릭 메뉴(ctxmenu.ts),
 * Ctrl 단축키(keys.ts), 다기능 그립 메뉴·여러 핫 그립, Shift 임시 직교. 화면 이벤트는 view.ts가 넘긴다.
 * OPTIONS·시스템 변수(GRIPS·GRIPSIZE·APERTURE·AUTOSNAP·PICKFIRST·PICKADD·PICKAUTO·SELECTIONPREVIEW·SHORTCUTMENU …)는
 * settings에 읽어 두고 바뀌면 바로 다시 읽는다(settings.ts, sysvars.ts onSysvarChange). 화면은 view.prefs로 같은 값을 본다.
 */
import { currentUcs, dirToUcs, isWorld, toUcs, toWcs } from './ucs';
import { beginOpen, type InputKind } from 'opencad-site-kit/analytics';
import { viewportModel } from './psltscale';
import type { Entity, ViewportEntity } from '../core/model';
import { MODEL_SPACE, PAPER_SPACE, normalizeHandle, tableKey } from '../core/model';
import { dirDegText, formatLength } from '../core/units';
import { OutlineLibrary } from '../text/fonts';
import { TextEngine } from '../text/layout';
import { collectTextUsage } from '../text/collect';
import { EngineClient, EngineError, type OpenResult, openShare } from './engine';
import { failureLine, openErrorInfo, openErrorText, type OpenErrorInfo } from './openerror';
import { markOpening } from './openmarker';
import { LoadPreview } from './loadpreview';
import { DocState } from './docstate';
import { CadView, type OverlayGeom, type Pt, type SnapKind } from './view';
import { CommandLine, halfwidthNumber, parsePointInput } from './commandline';
import type { MeasureResult } from './measure-result';
import { Picker, expandDisplayList } from './pick';
import { SELECT_HELP, SELECT_METHODS, SELECT_OPTIONS, runSelectMethod, selectMethodOf } from './selmethod';
import { DEFAULT_SNAPS, SNAP_NAMES, type SnapPoint, type ViewportSnap, findSnaps, mergeSnaps } from './snap';
import { type ViewportPick, geometryToPaper, layoutXfs, throughViewport, viewportPick, viewportSnaps } from './vpsnap';
import { coverBoxes } from './overlay-place';
import { type Acquired, type PolarTip, objectTrack, polarTrack } from './tracking';
import { activeEditor } from './textedit/editor';
import { type PolarSettings, angleBase, clockwise, otrackDirections, polarAddList, polarDirections, polarReference, shiftAcquire, trackAngleText } from './polar';
import type { Piece } from '../edit/geom/curve';
import { gripPoints } from '../edit/geom';
import { columnGripsFor } from './mtextcols-grips';
import { dynGrips, isDynamicReference } from '../edit/dynblock';
import { dropDetails, shownDetail, updateDetails } from './detail';
import { ask, closeMenu, closeOnBack, formatBytes, keyboardControl, setTabHidden, showMenu, toast, type ToastAction } from './ui/dom';
import { PHONE_WIDTH } from './ui/layout';
import { VIEW_COMMANDS } from './ui/mobileview';
import { docTitle, ft } from './filetext';
import { kindName as entityKindName } from '../edit/extract';
import { EditManager } from './edits';
import { type ViewportXf, layoutHasDrawing, layoutViewports, paperInfo } from './scene';
import { expandXrefBounds, xrefPicks } from './refs';
import type { EditOp, EditSession, Transaction } from '../edit/session';
import { isEditableTable } from '../edit/table/entity';
import { type CommandFallback, type CommitHook, type ContextMenuItem, type ContextMenuMode, type ContextMenuProvider, type DblClickHandler, type EntityClickHandler, type GripMenuProvider, type InputFilter, type PendingInput, type PointFilter, type ResolvedPoint, type SubSelection, bindCommitHooks } from './hooks';
import { cycleIsoPlane } from './viewtools-iso';
import { maximized } from './viewtools-vpmax';
import { DynInput, dynRelative } from './dyninput';
import { type Override, parseOverride, runPointOverride } from './osnap-override';
import { type ExtAnchor, findExtAnchor, segmentDirAt } from './snap';
import { DragGhost, type DropAction, commitDrag, dropMenuItems, pasteDragAsBlock, pressKind } from './dragmove';
import { Lasso } from './lasso';
import { CtrlTap, browserKey, composing, ctrlAction, latinName, onceKey, shortcutKey, textEntry, typedChar } from './keys';
import { commandLineMenu, commandMenu, idleMenu, osnapItems, showContextMenu } from './ctxmenu';
import { listGroups } from '../edit/util/groups';
import {
  type PickMode,
  type Settings,
  autoWindow,
  contextAction,
  gripHoverMenu,
  gripPickRadius,
  gripsOn,
  magnetCursor,
  objectTrackOn,
  pickMode,
  polarTrackOn,
  previewOn,
  readSettings,
  showSnapTip,
  showTrackTip,
  usePickfirst,
  withTracking,
} from './settings';
import { pdfSnaps, warmPdfSnaps } from './pdfsnaps';
import { browserSysvar, browserSysvarText, onSysvarChange, setBrowserSysvar } from './sysvars';
import { COORDS_NOTE, coordsMode, coordsText, nextCoordsMode } from './coords';
import { optionValue } from './options';
import { keywordLabelIs } from './dashcmds-ask';

export class CancelError extends Error {
  constructor() {
    super('취소');
  }
}

export interface Keyword {
  key: string;
  label: string;
}

/** 찍은 점의 객체 스냅(연관 치수 등). 결과의 snap이 null이면 스냅 없이 찍었거나 좌표를 입력한 것 */
export interface PointSnap {
  kind: SnapKind;
  handle?: string;
  handle2?: string;
  /** 점이 놓인 객체의 경로(블록 참조부터 안쪽 객체까지, 교차점은 둘 — snap.ts SnapPoint.on). 치수를 그 객체에 잇는다(771차) */
  on?: string[][];
  /** 지연된 접점(getPoint의 deferTan): point는 원·호 위 찍은 자리, 접점은 명령이 다음 점으로 구한다 */
  deferred?: boolean;
  /** 지연된 접점이 놓인 곡선(블록 참조 안의 것과 밑그림의 것은 handle로 다시 찾을 수 없다 — snap.ts SnapPoint.piece) */
  piece?: Piece;
  /** 도면 공간에서 뷰포트에 보이는 모형 객체에 잡은 점(getPoint의 viewportSnaps — handle·handle2는 모형 객체): 그 뷰포트와 모형 좌표 */
  viewport?: ViewportSnap;
}

/**
 * 점 요청의 결과. 클릭으로 찍었으면 그때 누른 보조키(shift·ctrl, ⌘는 ctrl로)를 눌렀을 때만 true로 싣는다
 * (그립 복사의 Ctrl 간격 맞춤 등). 좌표 입력·스냅 재지정으로 만든 점에는 없다.
 * z: 좌표 입력(x,y,z·@ 상대 좌표·원통·구 좌표)·점 필터(.XY 등)가 정한 WCS Z. 없으면 Z를 주지 않은 점이다(3D 명령은 고도를 쓴다).
 * point는 늘 평면 좌표이고, 2D 명령은 z를 쓰지 않는다(평면 객체는 고도에 그린다). touch: free 요청에서 손가락으로 눌렀을 때만 true
 */
export type PointResult = { point: Pt; z?: number; snap?: PointSnap | null; shift?: boolean; ctrl?: boolean; touch?: boolean } | { keyword: string } | { text: string } | { enter: true };

interface PointRequest {
  kind: 'point';
  prompt: string;
  /** 기준점(z가 있으면 3D 명령의 기준점 — @ 상대 좌표가 그 Z를 잇는다) */
  base: (Pt & { z?: number }) | null;
  keywords: Keyword[];
  /** 끌기 미리보기. snap은 지금 커서가 잡은 객체 스냅(지연된 접점 미리보기 등) */
  rubber?: (p: Pt, snap?: PointSnap | null) => { pts: number[]; closed?: boolean; fill?: boolean; dashed?: boolean }[];
  ghost?: (p: Pt, snap?: PointSnap | null) => OverlayGeom[];
  /** 커서 툴팁 글(DIST 다중 점의 누적 거리). 객체 스냅·추적 툴팁이 먼저다 */
  tip?: (p: Pt) => string | null;
  /**
   * 누른 자리를 그대로 받는 요청(빠른 측정 — 776차): 객체 스냅 · 추적 · 직교 · 동적 입력 칸 · 도면 한계를 쓰지 않고, 고무줄 대신 커서가 움직일 때마다
   * 이것을 부른다(시프트를 누르고 뗄 때도). 손가락은 정밀 조준 중일 때만
   */
  free?: (p: Pt, by: { shift: boolean; touch: boolean }) => void;
  /** 접점(TAN)을 지연된 접점으로 받는다(명령이 다음 점을 받은 뒤 접점을 구한다 — LINE·PLINE·XLINE·CIRCLE) */
  deferTan: boolean;
  /** 지연된 접점을 선에도 받는다(원을 그리는 명령) */
  deferTanLines: boolean;
  /** 이 요청에서만 쓰는 객체 스냅(객체 스냅이 꺼져 있어도 — CIRCLE Ttr·TTT의 접점). 찍은 곳에 없으면 다시 묻는다 */
  snaps: ReadonlySet<SnapKind> | null;
  /** Ctrl(⌘)을 눌렀다 떼면(그 사이 다른 키·클릭 없이) 이 키워드로 끝낸다(다기능 그립의 Ctrl 순환) */
  ctrlTap: string | null;
  /** 객체에 잡힌 스냅 점의 Z를 결과 z로(LINE·CIRCLE 중심·3D 명령 — AutoCAD OSNAPZ 0, 1이면 받지 않는다) */
  snapZ: boolean;
  /** 도면 공간에서 뷰포트에 보이는 모형 객체에도 스냅한다(DIST — vpsnap.ts) */
  viewportSnaps: boolean;
  allowText: boolean;
  /** 명령이 글을 받는다고 한 요청(allowText): 객체 스냅 재지정 이름도 글로 돌려준다 */
  freeText: boolean;
  /** 친 글은 좌표 꼴이어도 점으로 읽지 않고 글 그대로(클릭만 점 — 글 입력 물음 askString, 538차) */
  rawText: boolean;
  /** 숫자만 입력하면 직접 거리 입력 대신 문자로 돌려준다(각도·축척 입력) */
  preferNumber: boolean;
  /** 물음을 지금 화면 언어로 다시 만드는 함수(PointOptions.relabel — 341차) */
  relabel?: () => string;
  /** 이 입력을 기다리는 명령(실행의 취소 신호). 명령이 끝날 때 자기 요청만 치운다 */
  signal: AbortSignal;
  resolve: (r: PointResult) => void;
  reject: (e: unknown) => void;
}

/**
 * 객체를 고른 결과. shift: 고를 때 Shift를 누르고 있었는지(자르기·연장 전환 등).
 * viewport: 도면 공간에서 뷰포트에 보이는 모형 객체를 고른 것(getEntity의 viewportPick — handle은 모형 객체, point는 종이 좌표)
 */
export type EntityPick = { handle: string; point: Pt; shift?: boolean; viewport?: ViewportSnap };
export type EntityResult = EntityPick | { keyword: string } | { enter: true };
/** getEntity(…, { emptyPick: true })에서 빈 곳을 누르거나 좌표를 입력한 결과(point는 도면 좌표, 스냅 없음) */
export type EmptyPick = { point: Pt; empty: true; shift?: boolean };
/**
 * getEntity 옵션. emptyPick: 빈 곳 클릭·좌표 입력도 돌려받는다(EmptyPick).
 * viewportPick: 배치의 도면 공간에서 그 자리에 배치 객체가 없으면 단일 뷰포트에 보이는 모형 객체를 고른다(치수 명령 — vpsnap.viewportPick)
 */
export interface EntityOptions {
  emptyPick?: boolean;
  viewportPick?: boolean;
}

interface EntityRequest {
  kind: 'entity';
  prompt: string;
  keywords: Keyword[];
  emptyPick: boolean;
  viewportPick: boolean;
  signal: AbortSignal;
  resolve: (r: EntityResult | EmptyPick) => void;
  reject: (e: unknown) => void;
}

/** 객체 선택 중 한 번의 고르기(명령 취소 U가 되돌린다). removed: 바꾸기(PICKADD 0)로 빠진 것 */
interface SelectStep {
  handles: string[];
  mode: 'add' | 'remove';
  removed?: string[];
}

interface SelectRequest {
  kind: 'select';
  prompt: string;
  keywords: Keyword[];
  remove: boolean;
  /** 단일(SI): 한 번 고르면 끝 */
  single: boolean;
  /** 다중(M): 강조 없이 모아 두었다가 Enter로 더한다 */
  multiple: string[] | null;
  /** 이 선택 프롬프트에서 고른 단계(U) */
  history: SelectStep[];
  signal: AbortSignal;
  resolve: (r: { handles: string[] } | { keyword: string }) => void;
  reject: (e: unknown) => void;
}

type Request = PointRequest | EntityRequest | SelectRequest;

/** 마지막 점(LASTPOINT — z: 그 점을 Z와 함께 정했을 때) */
type LastPoint = (Pt & { z?: number }) | null;
/** 문서마다 기억(648·661차): 직전 선택(P)·만든 객체(L)·마지막 점·다시 부를 직전 명령 */
type DocMemo = { prev: string[]; created: string[]; point: LastPoint; command: string | null };

export type { CommitHook, ContextMenuItem, ContextMenuProvider, EntityClickHandler, InputFilter, PendingInput, PointFilter, ResolvedPoint } from './hooks';

/** 점 요청 옵션(CommandContext.getPoint) */
export interface PointOptions {
  /** 기준점(고무줄·@ 상대 좌표). z가 있으면(3D 명령) @ 상대 좌표가 그 Z를 잇는다 */
  base?: (Pt & { z?: number }) | null;
  keywords?: Keyword[];
  rubber?: PointRequest['rubber'];
  /** 물을 때 먼저 그려 두는 고무줄: 손가락은 커서가 없어 rubber가 불리지 않는다(면적의 점을 찍는 동안 두른 모양 — 776차) */
  drawn?: ReturnType<NonNullable<PointRequest['rubber']>>;
  ghost?: PointRequest['ghost'];
  /** 커서 툴팁 글(객체 스냅 이름·추적 툴팁이 없을 때) */
  tip?: PointRequest['tip'];
  free?: PointRequest['free'];
  allowText?: boolean;
  /** allowText와 함께: 친 글은 좌표 꼴이어도 글 그대로(PointRequest.rawText — 538차) */
  rawText?: boolean;
  preferNumber?: boolean;
  /** 접점 스냅을 지연된 접점으로 받는다 */
  deferTan?: boolean;
  /** 지연된 접점을 선에도 받는다(원을 그리는 명령) */
  deferTanLines?: boolean;
  /** 이 요청에서만 쓰는 객체 스냅(객체 스냅이 꺼져 있어도) */
  snaps?: SnapKind[];
  /** Ctrl을 눌렀다 떼면 이 키워드로 끝낸다 */
  ctrlTap?: string;
  /**
   * 객체에 잡힌 스냅 점(끝점·중간점·중심·교차점·근처점 등)의 Z를 결과 z로 받는다(LINE·CIRCLE 중심·3DPOLY·3DFACE — AutoCAD OSNAPZ 0).
   * OSNAPZ 1(App.osnapZ)이면 받지 않는다(지금 고도)
   */
  snapZ?: boolean;
  /**
   * 배치의 도면 공간에서 뷰포트에 보이는 모형 객체에도 스냅한다(도움말 "To Set Dimension Scale for Creating Dimensions in a Layout":
   * 도면 공간에서 객체 스냅으로 모형 공간 점에 스냅한다). 결과 snap.viewport에 그 뷰포트와 모형 좌표를 싣는다(DIST의 투영 거리)
   */
  viewportSnaps?: boolean;
  /**
   * 물음을 지금 화면 언어로 다시 만드는 함수(341차): 물음에 앱 낱말을 화면 언어로 옮겨 끼웠으면(uiText — 물음을 만든 때의 언어 글) 함께 준다.
   * 물음이 떠 있는 동안 언어를 바꾸면 App.relabelPrompt가 이 함수로 물음을 새 언어로 다시 만든다(한국어 원문만으로 된 물음은 번역층이 다시 옮겨 필요 없다)
   */
  relabel?: () => string;
}

export interface CommandContext {
  app: App;
  /** measure: 측정 결과 값(명령행 글은 그대로, 휴대폰 보기 모드의 결과 카드가 쓴다) */
  print(text: string, cls?: 'err' | 'res', measure?: MeasureResult): void;
  getPoint(prompt: string, opt?: PointOptions): Promise<PointResult>;
  getEntity(prompt: string, keywords?: Keyword[]): Promise<EntityResult>;
  /** viewportPick만: 도면 공간에서 뷰포트에 보이는 모형 객체도 고른다(결과의 viewport) */
  getEntity(prompt: string, keywords: Keyword[] | undefined, opt: EntityOptions & { emptyPick?: false }): Promise<EntityResult>;
  /** emptyPick: 빈 곳 클릭·좌표 입력도 EmptyPick으로 돌려받는다(기존 호출의 동작은 그대로) */
  getEntity(prompt: string, keywords: Keyword[] | undefined, opt: EntityOptions): Promise<EntityResult | EmptyPick>;
  /** 객체 고르기(이미 고른 것이 있으면 그것). 빈 배열이면 아무것도 고르지 않음 */
  getSelection(prompt?: string, opt?: { keywords?: Keyword[]; noPickfirst?: boolean }): Promise<string[]>;
  /** 명령 안의 여러 단계를 한 번의 명령 취소로 묶는 번호 */
  group: number;
  /** 다른 명령 안에서 투명 명령으로 도는지('ZOOM 등 — 끝나면 바깥 명령으로 돌아간다) */
  transparent?: boolean;
  /**
   * 이 명령의 취소 신호(App.run — Esc·탭 바꿈·도면 닫기·다른 명령 시작으로 명령이 끝나면 aborted). 입력 요청 없이 기다리는 일(바쁨 막을 그릴 틈 등)
   * 뒤에 결과를 남기기 전에 본다(366차). App.run 밖에서 만든 문맥에는 없다
   */
  signal?: AbortSignal;
}

export interface Command {
  name: string;
  aliases?: string[];
  title: string;
  /** 다른 명령 중에도 실행(ZOOM 같은 투명 명령) */
  transparent?: boolean;
  /** 열린 도면이 없어도 실행 */
  noDoc?: boolean;
  /**
   * 프롬프트에서 작은따옴표를 붙여 친 이름('DIST)만 투명 명령으로 돈다. 리본·휴대폰 단추·메뉴로 시작하면
   * 투명이 아닌 명령처럼 앞 명령을 끝낸다(transparent가 참이면 이 값은 보지 않는다)
   */
  quotedTransparent?: boolean;
  /**
   * 고른 객체가 그대로 남는 편집(COPY 등 — 745차): 도면을 고쳤으면 끝날 때(Enter·종료·Esc) 고른 것을 푼다. MOVE·ROTATE·MIRROR는 스스로 푼다.
   * 남겨 두면 다음 편집 명령이 「객체 선택」을 건너뛰고 앞에서 고른 것으로 돌았다
   */
  deselect?: boolean;
  run(ctx: CommandContext, arg?: string): Promise<void> | void;
}

export interface UiHooks {
  refreshTabs(): void;
  refreshLayouts(): void;
  refreshStatus(): void;
  /** selection: 고른 것만 바뀜(setSelection — 411차: 고른 것에 기대지 않는 팔레트 탭은 다시 그리지 않는다) */
  refreshPalette(selection?: boolean): void;
  showStart(show: boolean): void;
  /** cancel이 있으면 진행 상자에 「취소」 단추(413차 — ?open= 받기) */
  /** 진행 덮개(null이면 걷는다). fraction < 0: 얼마나 걸릴지 모름(714차) */
  setBusy(text: string | null, fraction?: number, cancel?: () => void): void;
  /** 진행 상자 뒤로 그림이 보이게(도면을 여는 동안의 미리 보기) */
  setBusySeeThrough?(on: boolean): void;
  setCoords(text: string): void;
  openPalette(tab: string): void;
  /** 시작 화면에 열기 실패 안내를 남긴다(없으면 알림으로). size가 있으면 이름 뒤에 크기(화면 언어 꼴 — 언어를 바꾸면 새 꼴로, 349차) */
  showOpenError?(name: string, info: OpenErrorInfo, size?: number): void;
}

export class App {
  readonly engine: EngineClient;
  readonly view: CadView;
  readonly cmd: CommandLine;
  readonly fontLib: OutlineLibrary;
  readonly text: TextEngine;
  readonly docs: DocState[] = [];
  active: DocState | null = null;
  readonly edits: EditManager;
  ui!: UiHooks;
  readonly commands = new Map<string, Command>();
  private readonly aliases = new Map<string, string>();
  osnapOn = true;
  readonly snapModes = new Set<SnapKind>(DEFAULT_SNAPS);
  /**
   * OSNAPZ(AutoCAD 도움말: 저장하지 않는 세션 변수, 초기값 0). 켜면(1) 객체 스냅 점의 Z 대신 지금 고도(ELEVATION)를 쓴다.
   * 스냅의 Z를 받는 명령(LINE·CIRCLE 중심·3DPOLY·3DFACE)에만 뜻이 있다. OPTIONS 제도 탭의 "Z 값을 현재 고도로 대체"와 같은 값
   */
  osnapZ = false;
  private ortho = false;
  /** 격자 표시(F7)·격자 스냅(F9) */
  gridOn = false;
  snapOn = false;
  /** 극좌표 추적(F10)의 증분 각도, 라디안. 이 브라우저 변수 POLARANG(도)를 읽고 쓴다(AutoCAD는 레지스트리) */
  get polarInc(): number {
    return (this.settings.polarAng * Math.PI) / 180;
  }

  set polarInc(rad: number) {
    setBrowserSysvar('POLARANG', Math.round(((rad * 180) / Math.PI) * 1e9) / 1e9);
    if (this.settings.polarAng !== browserSysvar('POLARANG')) this.applySettings('POLARANG');
  }

  /** 극좌표 추가 각도(도, POLARADDANG — POLARMODE 4일 때 쓴다) */
  private polarAdd: number[] = [];
  /** 문서마다 마지막으로 그린 선분의 진행 방향(라디안) — 상대 극좌표(POLARMODE 1)의 0도 방향 */
  private readonly lastSegment = new WeakMap<DocState, number>();
  /** Shift로 획득(POLARMODE 8): 이번에 Shift를 누른 채 이미 뒤집은 스냅점(같은 점에 머무는 동안 다시 뒤집지 않는다) */
  private shiftAcq: Pt | null = null;
  /** 동적 입력(F12): 커서 옆에 프롬프트·거리·입력 중인 값 */
  dynOn = true;
  /**
   * 휴대폰 보기 모드: 보기·치수 확인만(그립 편집·두 번 눌러 편집·도면 영역 오른쪽 클릭 메뉴를 막고, 누르면 그 객체 하나만 고른다).
   * 화면(리본·명령행 숨김, 보기 단추 줄)은 ui/mobileview.ts가 맡는다
   */
  viewOnly = false;
  /**
   * 지금 찍는 오류 줄을 부른 쪽이 알림(토스트·시작 화면 안내 상자)으로 따로 보인다(reportOpenError·reportFetchError). 휴대폰 보기 모드는 명령 밖 오류 줄을
   * 오류 알림으로 보이는데(270차 — 명령행이 숨어 있다, ui/mobileview.ts) 이 줄은 또 띄우지 않는다
   */
  errorNoticed = false;
  /**
   * 보기 모드로 들어갈 때 도면마다의 명령 취소·다시 실행 맨 위 항목(251차). 보기 모드의 Ctrl+Z·Ctrl+Y는 이 위의 항목 —
   * 보기 모드에서 한 단계(도면층 시트의 켜고 끄기 등)·보기 모드에서 되돌린 단계 — 만 되돌리고 다시 한다(viewStep)
   */
  private readonly viewFloor = new WeakMap<EditSession, { undo: Transaction | null; redo: Transaction | null }>();
  /** 정밀 조준 없이 손가락으로 찍은 점: 손가락이 가려 보지 못하므로 객체 스냅 조준창을 넓힌다 */
  private blindTouch = false;
  private acquired: Acquired[] = [];
  private acqCandidate: { p: Pt; timer: number } | null = null;
  private request: Request | null = null;
  private running: { name: string; ctrl: AbortController } | null = null;
  /** 다시 부를 직전 명령(Enter·스페이스·오른쪽 클릭) — 지금 도면의(661차 — 문서마다 기억 `recall`) */
  private get lastCommand(): string | null {
    return this.recall.command;
  }
  private set lastCommand(name: string | null) {
    this.recall.command = name;
  }
  private groupSerial = 0;
  /** 고른 핸들을 넓히는 고리(PICKSTYLE 그룹 선택 등) */
  selectionExpander: ((handles: string[]) => string[]) | null = null;
  /** 확장 지점: 점 요청에서 객체 스냅이 잡히지 않은 점의 해석(추적·격자 스냅·직교)을 대신한다 — 등각투영 제도 */
  readonly pointFilters: PointFilter[] = [];
  /** 확장 지점: 명령행 입력을 요청보다 먼저 본다 — 점 프롬프트의 DRAG */
  readonly inputFilters: InputFilter[] = [];
  /** 확장 지점: 끌기 미리보기 모드(DRAGMODE 0 끄기·1 켜기·2 자동). 없으면 자동 */
  dragPreviewMode: (() => number) | null = null;
  /** 확장 지점: 명령 없이 Ctrl+클릭한 객체(하이퍼링크 linkClick보다 먼저) — 연관 배열 항목 고르기 */
  readonly entityClickHandlers: EntityClickHandler[] = [];
  /** 확장 지점: 명령 없이 두 번 누른 객체(종류별 기본 편집보다 먼저) */
  readonly dblClickHandlers: DblClickHandler[] = [];
  /** 확장 지점: 명령 없이 객체 안의 부분을 고르는 상태(누르기·키·강조) — 표 셀 고르기(28차) */
  readonly subSelections: SubSelection[] = [];
  /** 확장 지점: 다기능 그립 메뉴 항목(그립 위에 커서를 올리거나 오른쪽 클릭) */
  readonly gripMenuProviders: GripMenuProvider[] = [];
  /** 확장 지점: 등록되지 않은 이름을 쳤을 때(알 수 없는 명령 안내보다 먼저) — 시스템 변수 이름 바로 입력 */
  readonly commandFallbacks: CommandFallback[] = [];
  /** 확장 지점: 편집 확정 고리(문서를 열 때 편집 세션에 잇는다) — 주석 축척·도면층 이전·연관 배열 경로 따라가기 */
  readonly commitHooks: CommitHook[] = [];
  /** 확장 지점: 도면 영역 오른쪽 클릭 메뉴(기본·편집·명령 모드)에 항목 더하기 */
  readonly contextMenuProviders: ContextMenuProvider[] = [];
  /** 누른 채 끌기를 올가미로(AutoCAD LASSO 켜짐). 끄면 직사각형 창 */
  lassoOn = true;
  /** 최근 명령(앞이 최근, 오른쪽 클릭·명령행 메뉴) */
  readonly recentCommands: string[] = [];
  /** 최근 입력(명령 중에 친 좌표·값, 앞이 최근) */
  readonly recentInputs: string[] = [];
  /** 동적 입력 칸(거리·각도 또는 X·Y)의 잠금 */
  readonly dyn = new DynInput();
  /** 객체 스냅 재지정(다음 한 점만): 그 점 요청과 쓸 스냅(빈 집합 = 스냅 없이) */
  private snapOverride: { req: Request; modes: Set<SnapKind> } | null = null;
  /** 임시 추적점(TT): 그 점 요청에서만 객체 스냅 추적이 꺼져 있어도 쓴다 */
  private tempTrack: { req: Request; points: Acquired[] } | null = null;
  /** 연장선 획득점·평행 방향(커서를 끝점·선분 위에 잠시 머물러 얻는다)과 얻는 중인 후보 */
  private extAnchors: ExtAnchor[] = [];
  private parDirs: { dir: Pt; at: Pt }[] = [];
  private extCandidate: { key: string; timer: number } | null = null;
  /** Shift를 누르고 있는지(임시 직교 반전) */
  private shiftHeld = false;
  /** 마지막 포인터 이동(Shift를 누르고 뗄 때 다시 해석) */
  private lastMove: { w: Pt; s: Pt; ev: PointerEvent } | null = null;
  /**
   * 왼쪽 버튼을 누른 곳의 뜻(명령이 없을 때): 그립, 끌어 옮기기, 창·올가미, 부분 고르기(표 셀) 끌어 넓히기(30차 — sub가 없으면
   * Esc로 그만둔 끌기라 떼기까지 무시)
   */
  private press: { kind: 'grip' | 'move' | 'window' | 'sub'; world: Pt; screen: Pt; ghost?: DragGhost; lasso?: Lasso; started?: boolean; sub?: SubSelection } | null = null;
  /** 오른쪽 버튼 끌어 놓기(고른 객체 위에서 누른 자리, 끄는 동안의 미리보기, 놓은 뒤 메뉴가 열려 있는지) */
  private rightPress: { world: Pt; ghost?: DragGhost; menu?: boolean } | null = null;
  /** 명령 없이 객체를 고른 마지막 클릭(두 번 누르기의 두 번째 클릭이 막 생긴 그립을 눌러도 그립 편집으로 가지 않게) */
  private lastPickClick: { time: number; screen: Pt } | null = null;
  /**
   * 마지막 누르기(onClick)가 손가락 톡이었는지(268차): 브라우저의 dblclick은 MouseEvent라 pointerType이 없다. 두 번 톡 뒤의 dblclick 바로 앞에는
   * 두 번째 톡의 onClick이 돌므로(화면은 손가락을 뗄 때 누르기를 넘긴다) 그 종류로 두 번 누르기의 고르기 거리를 정한다.
   * 끌기로 끝나 onClick이 오지 않는 마우스·펜 누르기는 onDown이 적는다(269차)
   */
  private lastClickTouch = false;
  /** 핫 그립(Shift+클릭으로 여럿) */
  private hotGrips: Pt[] = [];
  /** 커서가 올라간 그립과 다기능 그립 메뉴 타이머 */
  private hoverGrip: { point: Pt; timer: number; shown: boolean } | null = null;
  /** 창·올가미 선택 미리보기를 다시 구할 시각 */
  private previewAt = 0;
  /** 마지막 점 요청과 DRAG로 끌기 미리보기를 켠 점 요청(DRAGMODE 켜기) */
  private lastPointRequest: PointRequest | null = null;
  private dragFor: PointRequest | null = null;
  /**
   * 문서마다 고르기 단서 — 직전 선택(P)·만든 객체(L·연속 치수의 직전 치수·`entlast`). 648차: 전에는 App 하나에 둬 다른 도면에서 남긴
   * 핸들 글이 이 도면의 같은 핸들 객체(다른 객체)를 골랐다 — 핸들은 도면마다 따로 매긴다(AutoCAD 이전·마지막도 그 도면의 객체).
   * 661차: 마지막 점(`point` — LASTPOINT·@ 상대 좌표·LINE Enter 이어 그리기)·다시 부를 직전 명령(`command`)도 문서마다 — 전에는 App
   * 하나라 도면 B로 바꾸면 도면 A의 점·명령을 썼다. AutoCAD는 여러 도면을 열면 도면마다 따로 쥔다(LASTPOINT 「Saved in: Not-saved」)
   */
  private readonly pickMemo = new WeakMap<DocState, DocMemo>();
  /** 그 문서의 고르기 단서·마지막 점·직전 명령(처음이면 만듦; 문서가 없으면 버리는 빈 단서) */
  pickMemoOf(st: DocState | null): DocMemo {
    if (!st) return { prev: [], created: [], point: null, command: null };
    let m = this.pickMemo.get(st);
    if (!m) this.pickMemo.set(st, (m = { prev: [], created: [], point: null, command: null }));
    return m;
  }
  /**
   * 지금 도면의 마지막 점·직전 명령 칸(661차 — `lastPoint`·`lastCommand`가 읽고 쓰는 한 곳). 도면이 없으면(시작 화면·모두 닫은 뒤)
   * 버리는 빈 단서 — 다시 부를 명령·마지막 점이 없다(695차: 전에는 App 하나의 칸에 마지막으로 쓴 값을 들어 모두 닫은 뒤 Enter가 닫은
   * 도면의 명령을 다시 불렀다; AutoCAD 「AutoCAD does not have a command line in a zero document state.」)
   */
  private get recall(): Pick<DocMemo, 'point' | 'command'> {
    return this.pickMemoOf(this.active);
  }
  /** 직전 선택(P 옵션) — 지금 도면의 */
  get lastSelection(): string[] {
    return this.pickMemoOf(this.active).prev;
  }
  set lastSelection(hs: string[]) {
    this.pickMemoOf(this.active).prev = hs;
  }
  /** 만든 객체(L 옵션·연속 치수 등 — 최근 50) — 지금 도면의 */
  get lastCreated(): string[] {
    return this.pickMemoOf(this.active).created;
  }
  set lastCreated(hs: string[]) {
    this.pickMemoOf(this.active).created = hs;
  }
  /** 마지막 점(LASTPOINT) — 지금 도면의(661차). z: 그 점을 Z와 함께 정했을 때(좌표 입력의 Z·3D 명령의 정점) — @ 상대 좌표가 잇는다 */
  get lastPoint(): LastPoint {
    return this.recall.point;
  }
  set lastPoint(p: LastPoint) {
    this.recall.point = p;
  }
  private cursorWorld: Pt | null = null;
  private windowStart: { screen: Pt; world: Pt; viaClick: boolean } | null = null;
  private pickers = new Map<string, Picker>();
  private hoverHandle: string | null = null;
  private hoverTimer = 0;
  private readonly fontsReady = new WeakMap<DocState, Promise<void>>();
  /** OPTIONS·시스템 변수에서 읽은 화면·입력 설정(바뀌면 onSysvarChange로 다시 읽는다) */
  settings: Settings = readSettings(optionValue);

  constructor(drawingParent: HTMLElement) {
    const fontBase = new URL('fonts/noto-sans-kr/', document.baseURI).href;
    this.engine = new EngineClient(fontBase);
    this.engine.onEditFailed = (docId, message) => this.resyncWorkerDoc(docId, message);
    this.fontLib = new OutlineLibrary(fontBase);
    this.text = new TextEngine(this.fontLib);
    this.view = new CadView(drawingParent);
    this.edits = new EditManager(this);
    this.cmd = new CommandLine(drawingParent, {
      submit: (t) => this.onInput(t, true),
      cancel: () => this.cancel(),
      suggest: (p) => this.suggest(p),
      keyword: (k) => this.onInput(k),
      repeat: () => {
        const again = this.repeatName;
        if (again) void this.run(again);
      },
      selecting: () => this.request?.kind === 'select',
    });
    // 도면 위 측정 결과 글·커서 툴팁이 비킬 떠 있는 판: 명령행과 셸이 더하는 것(휴대폰 보기 모드의 측정 띠·특성 시트)
    this.view.covers = () => coverBoxes(this.view.el, [this.cmd.el, ...this.coverEls]);
    this.view.fitCover = () => coverBoxes(this.view.el, [this.cmd.el])[0] ?? null;
    this.view.on({
      move: (w, s, ev) => this.onMove(w, s, ev),
      down: (w, s, ev) => this.onDown(w, s, ev),
      click: (w, s, ev) => this.onClick(w, s, ev),
      drag: (a, b, done, ev) => this.onDrag(a, b, done, ev),
      context: (w, s, ev, held) => this.onContext(w, s, ev, held),
      rightDown: (w, s, ev) => this.onRightDown(w, s, ev),
      rightDrag: (a, b, phase, ev) => this.onRightDrag(a, b, phase, ev),
      dblclick: (w, s) => this.onDblClick(w, s),
      leave: () => {
        // COORDS 0은 지정한 점을 그대로 둔다. 점을 묻는 동안에도 마지막 값을 둬서 좌표 표시를 눌러 COORDS를 바꿀 수 있게 한다
        if (coordsMode() !== 0 && this.request?.kind !== 'point') this.ui.setCoords('');
      },
      viewChanged: () => {
        this.refreshSelectionOverlay();
        this.ui?.refreshStatus();
        this.scheduleDetail();
        // 열린 글 편집기는 다음 그리기 틀에 한 번 자리를 맞춘다(422차 — 전에는 편집기가 틀마다 보기를 읽었다)
        activeEditor()?.follow();
      },
      viewportView: (vp, patch, hand) => this.onViewportView(vp, patch, hand),
    });
    // 길게 눌러 정밀 조준: 보기 모드이거나 명령이 점·객체를 기다릴 때
    this.view.aimEnabled = () => this.viewOnly || !!this.request;
    this.cmd.onChange = (t) => {
      this.view.overlay.dynInput = this.dynOn && t ? t : null;
      this.updateDynFields();
      this.view.requestOverlay();
    };
    // 동적 입력 칸의 Tab, 올가미 중 스페이스바(명령행 입력란에 초점이 있어도)
    this.cmd.intercept = (ev) => this.interceptKey(ev);
    this.cmd.onContext = (ev) => showContextMenu(ev.clientX, ev.clientY, commandLineMenu(this, () => this.cmd.historyText(), this.cmd.selectedText()));
    // 가운데 버튼 두 번 누르기도 메뉴의 전체 보기처럼 다시 그리기를 끝낸 뒤에 범위를 본다
    this.view.onZoomExtents = () => void this.zoomToExtents();
    this.view.onRestore = () => {
      const r = this.view.renderer;
      // 편집 덧그림(다시 짓기 전 바뀐 객체)·깊이 확대 세부 장면도 — 전에는 옛 문맥 핸들을 쥐어 되찾은 뒤 그 객체·그 영역이 비었다(408차)
      for (const d of this.docs) {
        for (const sc of d.scenes.values()) sc.reupload(r);
        for (const v of d.ltVariants.values()) v.scene.reupload(r);
        for (const e of d.edits.values()) e.overlay?.reupload(r);
      }
      for (const d of [this.view.detail, ...this.view.layoutDetails.values()]) d?.scene.reupload(r);
    };
    this.view.viewportModel = (st, vx) => viewportModel(this, st, vx);
    // 설정: 화면이 같은 값을 보게 넣고, OPTIONS·SYSVDLG·변수 이름 입력·setvar로 바뀌면 바로 다시 읽는다
    this.applySettings();
    onSysvarChange((name) => this.applySettings(name));
    this.view.gridInfo = () => {
      const st = this.active;
      if (!this.gridOn || !st) return null;
      let limits: [number, number, number, number] | undefined;
      if (st.onLayout) {
        const lay = st.layoutFor(st.displaySpace);
        if (lay) {
          const p = paperInfo(lay, null);
          limits = [p.minX, p.minY, p.maxX, p.maxY];
        }
      }
      return { x: st.grid.x, y: st.grid.y, major: st.grid.major, baseX: st.snap.baseX, baseY: st.snap.baseY, limits, ucs: currentUcs(st) };
    };
    // 글 칸(명령행·대화 상자·팔레트 칸·글 편집기)에서 입력기가 조합 중인 키(Enter·Space·Esc·Tab·화살표 — composing)는 그 칸의 조합이 맡는다(377차):
    // 창의 앞 단계(capture)에서 앱 듣개로 가지 않게 한다 — 덜 된 글로 명령을 돌리거나 상자를 확인·닫거나 쓴 글을 지우지 않게. 기본 동작은 막지 않는다(조합이 이어지게)
    window.addEventListener(
      'keydown',
      (ev) => {
        const t = ev.target as HTMLElement | null;
        // 새로 누른 키(되풀이 아님)는 앱 키 처리에 닿을 때까지 「앱이 받은 누름」이 아니다(384차 — heldElsewhere: 메뉴·상자가 받은 키의 되풀이를 거른다).
        // 되풀이는 처음 누름을 받은 층(402차 — 대화 상자·메뉴·팔레트·글 편집기, 아니면 앱 키 길)에서만: 처음 누름이 연 상자를 그 Enter의 되풀이가 확인했다.
        // 층 안의 Enter·Delete와 키보드로 고른 단추의 Enter는 처음 누름만(onceRepeat). 막은 되풀이는 기본 동작(단추 누르기)도 막는다. 창을 떠나면 잊는다(release)
        const layer = keyLayer(t);
        if (!ev.repeat) {
          this.heldKey = null;
          this.heldLayer = layer;
        } else if (layer !== this.heldLayer || onceRepeat(ev, t, layer)) {
          ev.preventDefault();
          ev.stopImmediatePropagation();
          return;
        }
        if (composing(ev) && !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) ev.stopImmediatePropagation();
      },
      true,
    );
    window.addEventListener('keydown', (ev) => {
      this.ctrlTapKey(ev, true);
      this.onKey(ev);
    });
    window.addEventListener('keyup', (ev) => {
      if (ev.key === 'Shift') this.setShift(false);
      this.ctrlTapKey(ev, false);
    });
    // Ctrl을 누른 채 찍거나 창을 떠나면 Ctrl 한 번 누르기가 아니다. 창을 떠나면 keyup이 오지 않아 Shift 직교 잠시 켜기도 푼다(384차 — 남으면 돌아와 친 거리가 남은 직교 방향으로 갔다).
    // 뒤로·앞으로 가기로 이 쪽을 떠날 때(pagehide — 387차: 브라우저가 쪽을 멈춰 두었다 그대로 되살린다, blur가 오지 않을 수 있다)도 같이 푼다.
    // 쪽을 떠나거나 탭이 숨을 때(394차 — 아래 visibilitychange)는 누르고 있던 손가락·단추·끌기도 놓고(떼기가 오지 않는다) 바뀐 도면을 곧바로 자동 저장한다(onHide)
    window.addEventListener('pointerdown', () => this.ctrlTap.cancel(), true);
    const release = (leaving: boolean) => {
      this.ctrlTap.cancel();
      this.setShift(false);
      // 누른 채 떠난 키(402차): 돌아와 오는 그 키의 되풀이는 받지 않는다(새로 누를 때까지 — 위 창 앞 단계)
      this.heldKey = null;
      this.heldLayer = undefined;
      if (!leaving) return;
      this.view.releaseHeld();
      this.dropPress();
      this.onHide?.();
    };
    for (const type of ['blur', 'pagehide']) window.addEventListener(type, () => release(type === 'pagehide'));
    if (typeof document.addEventListener === 'function') {
      // 앱 안에서는 브라우저 기본 메뉴를 막는다(입력란·편집 가능한 곳·고른 글이 있을 때는 그대로)
      document.addEventListener(
        'contextmenu',
        (ev) => {
          const t = ev.target as HTMLElement | null;
          if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable || t.closest?.('a[href]'))) return;
          const sel = window.getSelection?.();
          if (sel && !sel.isCollapsed) return;
          ev.preventDefault();
        },
        true,
      );
      // 탭 숨김 듣개 하나(394차): 휴대폰 브라우저는 숨은 탭을 알림 없이 없앨 수 있다(pagehide·beforeunload 없이 — 숨김이 마지막 사건). 숨으면 위 풀기·자동 저장,
      // 폴링·시간으로 닫는 알림은 멈추고(setTabHidden — 보이면 다시) 자동 저장 30초 시계는 그대로 돈다. 다시 보이면 onShow(483차 — 시작 화면 최근 문서 다시 읽기)
      document.addEventListener('visibilitychange', () => {
        setTabHidden(document.hidden);
        if (document.hidden) release(true);
        else this.onShow?.();
      });
    }
  }

  /** 탭이 숨거나 쪽을 떠날 때(394차 — 자동 저장이 걸어 바뀐 도면을 곧바로 저장한다) */
  onHide: (() => void) | null = null;

  /**
   * 숨었던 탭이 다시 보일 때(483차 — 시작 화면이 최근 문서를 다시 읽는다: 숨은 사이 다른 탭이 연 문서, 자정을 넘기면 어제 연 파일의 날짜.
   * 전에는 되살린 쪽(pageshow persisted — 387차)만 다시 읽었다). 숨김 듣개는 앱에 하나 그대로
   */
  onShow: (() => void) | null = null;

  /**
   * 누른 채 끌던 것을 놓은 것 없이 그만둔다(394차 — 탭이 숨거나 쪽을 떠나는 동안은 떼기가 오지 않아, 돌아오면 올가미·창·끌어 옮기기 유령이 단추 없이
   * 커서를 따라갔다). 옮기기·복사·고르기는 하지 않는다. 그립 끌기는 점 물음(그립 편집)으로, 셀 범위는 지나간 데까지 그대로 남는다
   */
  private dropPress(): void {
    if (this.rightPress && !this.rightPress.menu) this.endRightDrag();
    const pr = this.press;
    if (!pr) return;
    this.press = null;
    const o = this.view.overlay;
    if (pr.lasso) {
      o.lasso = null;
      this.restorePrompt();
    }
    if (pr.ghost) {
      o.ghost = [];
      o.rubber = [];
      o.tip = null;
    }
    if (pr.kind === 'window' && !this.windowStart) o.windowRect = null;
    o.preview = [];
    this.view.requestOverlay();
  }

  /** 떠나기 경고 처리기 — 고친 도면이 있는 동안만 창에 걸려 있다(387차). 없으면 null */
  private leaveGuard: ((ev: BeforeUnloadEvent) => void) | null = null;

  /**
   * 떠나기 경고(beforeunload)는 고친 도면이 있는 동안만 건다(387차): 늘 걸어 두면 일부 브라우저(Firefox)가 뒤로 가기에 쪽을 멈춰 두는 캐시(bfcache)에
   * 넣지 않아 돌아올 때마다 처음부터 다시 읽었다. 도면의 고침 표시(EditSession.dirty — onDirty)가 바뀔 때와 도면을 닫을 때 맞춘다. 처리기도 부를 때 다시 본다
   */
  syncLeaveGuard(): void {
    const dirty = this.docs.some((d) => d.session?.dirty);
    if (dirty === !!this.leaveGuard) return;
    if (this.leaveGuard) {
      window.removeEventListener('beforeunload', this.leaveGuard);
      this.leaveGuard = null;
      return;
    }
    const guard = (ev: BeforeUnloadEvent) => {
      if (this.docs.some((d) => d.session?.dirty)) ev.preventDefault();
    };
    this.leaveGuard = guard;
    window.addEventListener('beforeunload', guard);
  }

  // -------------------------------------------------------------------------
  // 명령 등록·실행
  // -------------------------------------------------------------------------

  register(c: Command): void {
    this.commands.set(c.name.toUpperCase(), c);
    for (const a of c.aliases ?? []) this.aliases.set(a.toUpperCase(), c.name.toUpperCase());
  }

  /** 별칭을 더하거나(name) 지운다(null) — ALIASEDIT·사용자 별칭 */
  setAlias(alias: string, name: string | null): void {
    const a = alias.trim().toUpperCase();
    if (!a) return;
    if (name === null) this.aliases.delete(a);
    else this.aliases.set(a, name.trim().toUpperCase());
  }

  /** 지금 등록된 별칭 [별칭, 명령 이름] 목록 */
  aliasEntries(): [string, string][] {
    return [...this.aliases.entries()];
  }

  findCommand(name: string): Command | undefined {
    // 명령행판(-VIEW 등)이 따로 있으면 그것, 없으면 앞의 -를 떼고 찾는다
    const raw = name.trim().toUpperCase().replace(/^[_.']+/, '');
    const dash = this.commands.get(raw) ?? this.commands.get(this.aliases.get(raw) ?? '');
    if (dash) return dash;
    const n = raw.replace(/^-+/, '');
    return this.commands.get(n) ?? this.commands.get(this.aliases.get(n) ?? '');
  }

  private suggest(prefix: string): { name: string; title: string }[] {
    const p = prefix.toUpperCase().replace(/^[_.'-]+/, '');
    const out: { name: string; title: string; score: number }[] = [];
    const seen = new Set<string>();
    for (const [a, n] of this.aliases) {
      if (a.startsWith(p)) {
        const c = this.commands.get(n)!;
        out.push({ name: a, title: `${c.name} · ${c.title}`, score: a === p ? 0 : 1 + a.length });
      }
    }
    for (const c of this.commands.values()) {
      const n = c.name.toUpperCase();
      // 제목은 글자가 있을 때만 찾는다(745차 — 수 「0」·「1」이 제목 속 수에 걸려 CMDDIA·SNAPSTYL이 돌았다)
      if ((n.startsWith(p) || (/\p{L}/u.test(prefix) && c.title.includes(prefix))) && !seen.has(n)) {
        seen.add(n);
        out.push({ name: c.name, title: c.title, score: n === p ? 0 : 2 + n.length });
      }
    }
    return out.sort((a, b) => a.score - b.score);
  }

  /** 명령 실행. arg가 있으면 첫 프롬프트의 답으로 쓴다. quoted: 프롬프트에서 작은따옴표를 붙여 친 이름(quotedTransparent 명령이 투명으로) */
  async run(name: string, arg?: string, quoted = false): Promise<void> {
    const c = this.findCommand(name);
    if (!c) {
      const raw = name.trim().toUpperCase().replace(/^[_.']+/, '');
      for (const f of this.commandFallbacks) if (await f.run(raw, arg)) return;
      // 한글 자판(두벌식)·전각으로 친 이름(377차): 명령·별칭·위 고리로 못 찾았을 때만 같은 자리의 라틴 글자로 한 번 더(ㅣㅑㅜㄷ → LINE, ＬＩＮＥ → LINE).
      // 찾으면 그 명령을 돌린다 — 기록 줄(명령: LINE)이 실제로 돈 이름을 보인다. 그래도 없으면 친 글 그대로 알린다
      const latin = latinName(name);
      if (latin !== name) {
        if (this.findCommand(latin)) return this.run(latin, arg, quoted);
        const lr = latin.trim().toUpperCase().replace(/^[_.']+/, '');
        for (const f of this.commandFallbacks) if (await f.run(lr, arg)) return;
      }
      this.cmd.print(`알 수 없는 명령 "${ft(name)}". 도움말은 F1을 누르십시오.`, 'err');
      return;
    }
    if (!c.noDoc && !this.active) {
      this.cmd.print('열린 도면이 없습니다. 먼저 파일을 여십시오.', 'err');
      return;
    }
    const transparent = !!c.transparent || (quoted && !!c.quotedTransparent);
    const prev = this.running && !transparent ? this.running : null;
    if (prev) {
      this.cancel(true);
      // 앞 명령은 취소를 받은 뒤에도 더 묻지 못하고(요청이 곧바로 거절된다), 남긴 미리보기는 지금 지운다.
      // 앞 명령의 정리(finally)는 마이크로태스크 뒤에 오므로 새 명령의 요청·프롬프트를 건드리지 않게 한다.
      prev.ctrl.abort();
      this.resetCommandUi();
    }
    const outer = this.running && transparent ? this.running : null;
    const nested = !!outer;
    const saved = nested ? this.request : null;
    if (nested) this.request = null;
    const ctrl = new AbortController();
    if (!nested) this.running = { name: c.name, ctrl };
    const undoAt = this.active?.session?.undoTop();
    // 뒤로 단추(398차 — 휴대폰 뒤로 가기)는 명령 진행 중이면 Esc처럼 명령을 그만둔다(명령행 Esc·휴대폰 카드 ✕와 같은 길) — 바깥 명령 하나에 하나, 끝날 때 거둔다
    const offBack = nested ? null : closeOnBack(() => this.cmd.escape());
    this.lastCommand = c.name;
    remember(this.recentCommands, c.name);
    this.cmd.print(`명령: ${c.name}`);
    this.clearHover();
    this.clearGripHover();
    // 명령을 시작하면 표 셀 고르기를 푼다(ZOOM·PAN 같은 투명 명령은 그대로)
    if (!transparent) this.clearSubSelections();
    const ctx: CommandContext = {
      app: this,
      print: (t, cls, measure) => this.cmd.print(t, cls, measure),
      getPoint: (prompt, opt) => this.requestPoint(prompt, opt, ctrl.signal),
      getEntity: ((prompt: string, kws?: Keyword[], opt?: EntityOptions) => this.requestEntity(prompt, kws ?? [], ctrl.signal, opt ?? {})) as CommandContext['getEntity'],
      getSelection: (prompt, opt) => this.requestSelection(prompt ?? '객체 선택:', opt ?? {}, ctrl.signal),
      group: ++this.groupSerial,
      transparent: nested,
      signal: ctrl.signal,
    };
    try {
      await c.run(ctx, arg);
    } catch (e) {
      if (e instanceof CancelError) this.cmd.print('*취소*');
      else {
        console.error(e);
        // 메모리 실패는 영어 원문 대신 이미 있는 안내 글 한 줄(381차 — openerror.ts failureLine)
        this.cmd.print(failureLine(e, (m) => `오류: ${m}`), 'err');
      }
    } finally {
      offBack?.();
      // 자기 것만 치운다: 이 명령이 끝나기 전에 다른 명령이 이어받았으면(취소 직후 같은 틱의 새 명령, 스크립트,
      // 명령 안에서 시작한 명령) 그 명령의 요청·프롬프트·미리보기는 그대로 둔다
      if (this.request?.signal === ctrl.signal) this.request = null;
      if (nested) {
        // 바깥 명령이 아직 그 입력을 기다리면 되돌린다(그 사이 취소·이어받기로 끝났으면 되돌리지 않는다)
        if (!this.request && saved && !saved.signal.aborted && this.running === outer) {
          this.request = saved;
          // 투명 명령이 도는 동안 화면 언어를 바꿨으면 바깥 물음도 지금 언어로(341차)
          if (saved.kind === 'point' && saved.relabel) saved.prompt = saved.relabel();
          this.cmd.setPrompt(this.promptOf(saved));
          // 커서 옆 안내도 바깥 명령의 것으로(25차 헤드리스에서 찾음: 투명 명령의 안내가 커서를 움직일 때까지 남았다 — 휴대폰은 다음 터치까지)
          this.view.overlay.tip = saved.kind === 'select' ? saved.prompt.replace(/:\s*$/, '') : saved.prompt.replace(/\[.*$/, '').replace(/:\s*$/, '');
          this.view.requestOverlay();
        }
      } else {
        if (this.running?.ctrl === ctrl) this.running = null;
        if (!this.running) this.resetCommandUi();
        // 다른 명령이 이어받았으면(ctrl을 멈춤) 그 명령이 고른 것을 쓰므로 두고, 아무것도 고치지 않고 그만두었으면 고른 것도 그대로
        if (c.deselect && !ctrl.signal.aborted && this.active?.session?.undoTop() !== undoAt) this.clearSelection();
      }
    }
  }

  /** 명령의 프롬프트·미리보기·추적 표시를 지운다 */
  private resetCommandUi(): void {
    this.cmd.setPrompt('');
    const o = this.view.overlay;
    o.rubber = [];
    o.ghost = [];
    o.marks = [];
    o.quick = null;
    o.hotGrip = null;
    o.hotGrips = [];
    o.dynFields = null;
    this.hotGrips = [];
    this.snapOverride = null;
    this.tempTrack = null;
    this.clearTracking();
    o.tip = null;
    this.view.requestOverlay();
  }

  get busyCommand(): string | null {
    return this.running?.name ?? null;
  }
  /** 명령도 물음도 없다 */
  get idle(): boolean {
    return !this.request && !this.running;
  }

  /** 직전 명령(Enter·오른쪽 클릭 반복) */
  get lastCommandName(): string | null {
    return this.lastCommand;
  }

  /**
   * Enter·Space·Ctrl+J·명령행 빈 Enter가 다시 돌릴 직전 명령. 휴대폰 보기 모드는 보기 모드가 여는 명령(전체 보기·재기·점 좌표 —
   * VIEW_COMMANDS)만이고 밖이면 null(248차 — 편집 화면에서 쓴 편집 명령이 측정 띠로 다시 돌던 것). 편집 화면은 그대로
   */
  private get repeatName(): string | null {
    const c = this.lastCommand;
    return c && (!this.viewOnly || VIEW_COMMANDS.has(c)) ? c : null;
  }

  /** 명령 밖의 편집(끌어 옮기기 등)이 쓸 명령 취소 묶음 번호 */
  nextGroup(): number {
    return ++this.groupSerial;
  }

  /** 명령이 기다리는 입력(스크립트 실행기가 다음 입력을 넣을 때를 안다). 없으면 null */
  get pendingInput(): PendingInput | null {
    return this.request;
  }

  cancel(silent = false): void {
    if (this.request) {
      const r = this.request;
      this.request = null;
      r.reject(new CancelError());
    } else if (this.running) {
      this.running.ctrl.abort();
      this.running = null;
      if (!silent) this.cmd.print('*취소*');
    } else if (this.rightPress && (this.rightPress.ghost || this.rightPress.menu)) {
      // 오른쪽 버튼 끌기·끌어 놓기 메뉴: Esc는 끌기만 그만둔다(선택은 그대로 — 메뉴의 [취소]와 같다)
      if (this.rightPress.menu) closeMenu();
      this.endRightDrag();
    } else if (this.press?.kind === 'sub' && this.press.sub) {
      // 끌어서 고르던 셀 범위(30차): 끌기를 그만두고 고른 셀을 푼다(떼기까지 남은 끌기는 무시 — 창 선택으로 넘어가지 않게)
      this.press = { ...this.press, sub: undefined };
      this.clearSubSelections();
    } else if (this.windowStart || this.press?.lasso) {
      this.windowStart = null;
      this.press = null;
      this.view.overlay.windowRect = null;
      this.view.overlay.lasso = null;
      this.view.overlay.preview = [];
      this.view.requestOverlay();
    } else if (this.hotGrips.length) {
      // Esc 한 번 = 핫 그립 풀기, 두 번 = 선택 해제(AutoCAD와 같다)
      this.hotGrips = [];
      this.view.overlay.hotGrips = [];
      this.view.requestOverlay();
    } else if (this.active && this.active.selection.size) {
      this.clearSelection();
    } else if (this.subSelections.some((s) => s.active())) {
      // 고른 표 셀 풀기(도움말 "To Change the Appearance of Cell Borders" — Esc로 고른 것을 푼다)
      this.clearSubSelections();
    }
    this.cmd.setPrompt('');
  }

  /** 부분 고르기(표 셀)를 모두 풀고 강조를 다시 그린다 */
  clearSubSelections(): void {
    if (!this.subSelections.some((s) => s.active())) return;
    for (const s of this.subSelections) s.clear();
    this.refreshSelectionOverlay();
  }

  /** 명령 없이 누른 키를 부분 고르기(표 셀)가 먼저 본다: 명령·요청이 없고 명령행 입력이 비어 있을 때. 맡았으면 true */
  private subKey(ev: KeyboardEvent): boolean {
    if (this.request || this.running || this.viewOnly || !this.active || this.cmd.input.value) return false;
    return this.subSelections.some((s) => s.active() && s.key(ev));
  }

  /** 명령이 취소(abort)되면 그 명령의 요청을 거절한다(지금 요청이면 치운다) */
  private dropRequest(req: Request, reject: (e: unknown) => void): void {
    if (this.request === req) this.request = null;
    reject(new CancelError());
  }

  private promptOf(r: Request): string {
    if (!r.keywords.length) return r.prompt;
    if (r.prompt.includes('[')) return r.prompt;
    // 키워드가 모두 <기본값>으로 보이면 그대로(DIST "두 번째 점 지정 또는 <다중 점>:" — M을 쳐도 된다)
    if (r.keywords.every((k) => r.prompt.includes(`<${k.label}>`))) return r.prompt;
    const kw = r.keywords.map((k) => `${k.label}(${k.key})`).join('/');
    return r.prompt.replace(/:$/, '') + ` [${kw}]:`;
  }

  /**
   * 화면 언어를 바꾼 뒤(341차 — editor.ts가 languagechange에서 부른다): 떠 있는 점 물음이 다시 만드는 함수(PointOptions.relabel)를 주었으면
   * 새 언어로 다시 만들어 물음 줄·휴대폰 카드(지켜보는 쪽)·커서 옆 안내를 다시 그린다. 친 입력을 붙여 찍는 기록 줄도 새 물음으로 찍힌다.
   * 한국어 원문만으로 된 물음은 번역층이 글 마디의 원문으로 다시 옮기므로 그대로 두고, 이미 찍힌 기록 줄은 찍은 때의 글 그대로다
   */
  relabelPrompt(): void {
    const r = this.request;
    if (r?.kind !== 'point' || !r.relabel) return;
    r.prompt = r.relabel();
    this.cmd.setPrompt(this.promptOf(r));
    this.view.overlay.tip = r.prompt.replace(/\[.*$/, '').replace(/:\s*$/, '');
    this.view.requestOverlay();
  }

  private requestPoint(prompt: string, opt: Parameters<CommandContext['getPoint']>[1] = {}, signal: AbortSignal): Promise<PointResult> {
    return new Promise((resolve, reject) => {
      if (signal.aborted) return reject(new CancelError());
      const req: PointRequest = {
        kind: 'point',
        prompt,
        base: opt.base ?? null,
        keywords: opt.keywords ?? [],
        rubber: opt.rubber,
        ghost: opt.ghost,
        tip: opt.tip,
        free: opt.free,
        deferTan: !!opt.deferTan,
        deferTanLines: !!opt.deferTanLines,
        snaps: opt.snaps?.length ? new Set(opt.snaps) : null,
        ctrlTap: opt.ctrlTap ?? null,
        snapZ: !!opt.snapZ,
        viewportSnaps: !!opt.viewportSnaps,
        allowText: !!opt.allowText || !!opt.preferNumber,
        freeText: !!opt.allowText,
        rawText: !!opt.rawText,
        preferNumber: !!opt.preferNumber,
        relabel: opt.relabel,
        signal,
        resolve: (r) => {
          if (this.request === req) this.request = null;
          resolve(r);
        },
        reject,
      };
      this.request = req;
      this.lastPointRequest = req;
      if (opt.drawn && this.dragPreviewOn(req)) this.view.overlay.rubber = opt.drawn;
      this.dyn.sync(req);
      // 연장선·평행 획득점은 점을 찍을 때마다 새로(AutoCAD와 같다)
      this.extAnchors = [];
      this.parDirs = [];
      this.refreshAcquired();
      this.cmd.setPrompt(this.promptOf(req));
      this.view.overlay.tip = prompt.replace(/\[.*$/, '').replace(/:\s*$/, '');
      signal.addEventListener('abort', () => this.dropRequest(req, reject), { once: true });
      this.view.requestOverlay();
      // 화면에 보이는 PDF 밑그림의 선을 미리 읽는다(765차 — 휴대폰의 첫 누름에도 스냅이 걸리게)
      const st = this.active;
      if (st && this.snapModesFor(req)?.size) {
        warmPdfSnaps(this, st, st.space, () => this.view.visibleWorld());
        if (req.viewportSnaps && !st.isModel && !st.msVp) warmPdfSnaps(this, st, MODEL_SPACE);
      }
    });
  }

  /** PDF 밑그림의 선을 다 읽었다(pdfsnaps.ts): 멈춰 있는 커서에도 스냅이 뜨게 다시 푼다 */
  snapsReady(): void {
    const m = this.lastMove;
    if (m && this.request?.kind === 'point') this.onMove(m.w, m.s, m.ev, true);
  }

  private async requestSelection(prompt: string, opt: { keywords?: Keyword[]; noPickfirst?: boolean }, signal: AbortSignal): Promise<string[]> {
    const st = this.active;
    if (!st) return [];
    if (st.selection.size && !opt.noPickfirst) {
      if (usePickfirst(this.settings.pickfirst)) {
        const hs = [...st.selection];
        this.lastSelection = hs;
        return hs;
      }
      // PICKFIRST 0(명사/동사 선택 끄기): 명령 전에 고른 것은 쓰지 않고 풀고 새로 묻는다(AutoCAD와 같다)
      this.clearSelection();
    }
    const kws: Keyword[] = [
      { key: 'ALL', label: '전체' },
      { key: 'P', label: '이전' },
      { key: 'L', label: '마지막' },
      { key: 'R', label: '제거' },
      { key: 'A', label: '추가' },
      ...(opt.keywords ?? []),
    ];
    // 선택 방식(W·C·BOX·WP·CP·F)과 그 밖의 옵션(G·M·AU·SI·U): 명령의 키워드가 먼저
    for (const m of [...SELECT_METHODS, ...SELECT_OPTIONS]) if (!kws.some((k) => k.key.toUpperCase() === m.key)) kws.push(m);
    let removing = false;
    let single = false;
    let multiple: string[] | null = null;
    const history: SelectStep[] = [];
    /** 이 프롬프트에서 고른 단계(U가 되돌린다) */
    const step = (hs: string[], mode: 'add' | 'remove') => this.selectStep(history, hs, mode);
    const done = () => {
      const hs = [...st.selection];
      this.lastSelection = hs;
      return hs;
    };
    for (;;) {
      const r = await new Promise<{ handles: string[] } | { keyword: string }>((resolve, reject) => {
        if (signal.aborted) return reject(new CancelError());
        const req: SelectRequest = {
          kind: 'select',
          prompt,
          keywords: kws,
          remove: removing,
          single,
          multiple,
          history,
          signal,
          resolve: (x) => {
            if (this.request === req) this.request = null;
            removing = req.remove;
            multiple = req.multiple;
            resolve(x);
          },
          reject,
        };
        this.request = req;
        this.cmd.setPrompt(removing ? '객체 제거:' : prompt);
        this.view.overlay.tip = prompt.replace(/:\s*$/, '');
        signal.addEventListener('abort', () => this.dropRequest(req, reject), { once: true });
        this.view.requestOverlay();
      });
      if ('handles' in r) {
        this.lastSelection = r.handles;
        return r.handles;
      }
      const k = r.keyword.toUpperCase();
      const mode = removing ? 'remove' : 'add';
      let picked = false;
      // 보이는 객체 — 도면층이 꺼지거나 동결되지 않음(잠금은 보임). 마지막(L)이 씀(650차 — 전에는 L이 이 거르기를 거치지 않아
      // 끈·동결 도면층에 마지막으로 만든 보이지 않는 객체를 ERASE 「L」이 말없이 지웠다). 셈은 `DocState.shown` 한 곳(651차 — 리스프 ssget 「L」도 씀)
      const shown = (h: string) => st.shown(h);
      if (k === 'ALL') {
        // 모두 = 지금 공간에서 동결·잠긴 도면층을 뺀 객체 — 끈 도면층 객체는 고른다(658차 `DocState.allPick` — AutoCAD SELECT 「All」; 전에는
        // `shown`을 써 끈 도면층 객체를 빼고 잠긴 도면층 객체를 받았다). 범위(장면 + 편집 겹·숨긴 객체)는 SELECTALL·QSELECT·SELECTSIMILAR와
        // 같은 한 곳(695차 `DocState.allRange`)
        step(st.allRange(), mode);
        this.cmd.print(`${st.selection.size}개를 찾음`);
        picked = true;
      } else if (k === 'P' || k === 'L') {
        // 이전(P)·마지막(L)은 지금 공간(모형·배치·뷰포트 안 모형·블록 편집기)의 객체만(649차 — 전에는 도면의 모든 공간을 받아 배치에서
        // 보이지 않는 모형 객체를 지우거나 옮겼다). AutoCAD SELECT: 「The Previous selection set is ignored if you switch spaces.」,
        // 마지막 = 지금 공간에서 가장 최근에 만든 보이는 객체(「Selects the most recently created visible object.」 — 도면층이 동결·끔이
        // 아님, 650차 `shown`)
        const here = (h: string) => st.inSpace(h);
        step(k === 'P' ? this.lastSelection.filter(here) : this.lastCreated.filter((h) => here(h) && shown(h)).slice(-1), mode);
        picked = true;
      } else if (opt.keywords?.some((x) => x.key.toUpperCase() === k)) return Promise.reject(Object.assign(new Error('keyword'), { keyword: k }));
      else if (k === 'SI') single = true;
      else if (k === 'AU') {
        // 자동: 객체를 누르면 고르고 빈 곳이면 창(이미 기본 동작)
      } else if (k === 'M') multiple = [];
      else if (k === 'U') {
        const last = history.pop();
        if (!last) this.cmd.print('되돌릴 선택이 없습니다.');
        else {
          this.setSelection(last.handles, last.mode === 'add' ? 'remove' : 'add');
          // 바꾸기(PICKADD 0)로 빠졌던 것은 되살린다
          if (last.removed?.length) this.setSelection(last.removed, 'add');
          this.cmd.print(`${last.handles.length + (last.removed?.length ?? 0)}개를 되돌림, 총 ${st.selection.size}개`);
        }
      } else if (k === 'G') {
        const g = await this.requestPoint('그룹 이름 입력:', { allowText: true }, signal);
        const name = 'text' in g ? g.text.trim() : '';
        if (name) {
          const grp = listGroups(st.doc).find((x) => x.name.toUpperCase() === name.toUpperCase());
          if (!grp) this.cmd.print(`그룹 "${ft(name)}"이(가) 없습니다.`, 'err');
          else {
            const hs = grp.group.entities.map((h) => normalizeHandle(h)).filter((h) => st.doc.entityIndex.has(h));
            step(this.expandPick(hs), mode);
            this.cmd.print(`${hs.length}개를 찾음`);
            picked = true;
          }
        }
      } else {
        const m = selectMethodOf(k);
        const pk = m ? this.picker() : null;
        if (m && pk) {
          const hs = await runSelectMethod(m, { getPoint: (p, o) => this.requestPoint(p, o, signal), print: (t, c) => this.cmd.print(t, c) }, pk);
          if (hs) {
            step(this.expandPick(hs), mode);
            this.cmd.print(`${hs.length}개를 찾음`);
            picked = true;
          }
        }
      }
      // 단일(SI): 한 번 고르면 끝
      if (single && picked) return done();
    }
  }

  /** 객체 선택 중 한 번의 고르기: 실제로 바뀐 것만 단계로 남긴다(U). replace(PICKADD 0)는 더한 것과 뺀 것을 한 단계로 */
  private selectStep(history: SelectStep[], hs: string[], mode: PickMode): void {
    const st = this.active;
    if (!st) return;
    const before = new Set(st.selection);
    this.setSelection(hs, mode);
    const added = [...st.selection].filter((h) => !before.has(h));
    const removed = [...before].filter((h) => !st.selection.has(h));
    if (mode === 'replace') {
      if (added.length || removed.length) history.push({ handles: added, mode: 'add', removed });
      return;
    }
    const changed = mode === 'add' ? added : removed;
    if (changed.length) history.push({ handles: changed, mode });
  }

  /** 명령행 말고 보기 위에 떠 있는 판(셸이 더한다 — 휴대폰 보기 모드의 측정 띠·특성 시트). 도면 위 글이 비킨다(overlay-place.ts) */
  coverEls: Element[] = [];
  /** 파일이 연결된 래스터 이미지(열쇠 = 파일 이름 소문자) */
  readonly imageKeys = new Set<string>();
  /** 파일이 연결된 PDF 언더레이 페이지(열쇠 → 폭·높이, 인치) */
  readonly pdfPages = new Map<string, readonly [number, number]>();
  /** 선택한 객체의 그립(화면에 보이는 것) */
  gripList: { handle: string; id: string; point: Pt }[] = [];
  /**
   * 누른 그립(GRIPEDIT 명령이 쓴다). point = 누른 그립 점, items = 함께 움직일 그립(같은 점에 겹친 그립과
   * Shift+클릭으로 고른 다른 핫 그립 — 항목마다 제 그립 점)
   */
  hotGrip: { point: Pt; items: { handle: string; id: string; point: Pt }[] } | null = null;
  /** 파일을 연 뒤(빠진 글꼴 안내 등) */
  onOpened: ((st: DocState) => void) | null = null;
  /** 지금 도면이 바뀐 뒤(열기·탭 바꾸기·닫기 — activate 한 곳). 692차: 주소 줄의 파일 인자를 지금 도면에 맞춘다(viewlink-app이 단다) */
  onActivated: ((st: DocState | null) => void) | null = null;
  /** 지금 도면이 바뀐 뒤와, 도면을 고치거나 되돌리거나 객체를 숨기거나 참조를 이은 뒤에 부르는 것들(777차 — 방 면적표가 묵은 값을 다시 잰다. 783차 — 도면층 물량표도) */
  readonly activated = new Set<() => void>();
  readonly edited = new Set<() => void>();
  /** 뷰포트 표(타일 뷰포트 구성)가 편집으로 바뀌었을 때(VPORTS가 연결한다) */
  onVportsChanged: ((st: DocState) => void) | null = null;

  /** 명령행에 글을 넣은 것처럼(투명 명령의 결과를 멈춘 프롬프트에 넣을 때 등) */
  submitInput(text: string): void {
    this.onInput(text);
  }

  /** 사람이 Enter를 누른 것처럼(오른쪽 클릭 메뉴의 입력): 동적 입력 칸을 잠갔으면 그 점 */
  acceptInput(): void {
    this.onInput('', true);
  }

  /** 지금 점 요청에 객체 스냅 재지정(END·FROM·M2P·TT·.X …)을 건다(바로 가기 메뉴). 점 요청이 아니거나 이름이 아니면 false */
  applyOverrideInput(key: string): boolean {
    const r = this.request;
    const ov = parseOverride(key);
    if (r?.kind !== 'point' || !ov) return false;
    this.cmd.print(`${this.promptOf(r)} ${key}`);
    void this.applyOverride(r, ov);
    return true;
  }

  private requestEntity(prompt: string, keywords: Keyword[], signal: AbortSignal, opt: EntityOptions = {}): Promise<EntityResult | EmptyPick> {
    return new Promise((resolve, reject) => {
      if (signal.aborted) return reject(new CancelError());
      const req: EntityRequest = {
        kind: 'entity',
        prompt,
        keywords,
        emptyPick: !!opt.emptyPick,
        viewportPick: !!opt.viewportPick,
        signal,
        resolve: (r) => {
          if (this.request === req) this.request = null;
          resolve(r);
        },
        reject,
      };
      this.request = req;
      this.cmd.setPrompt(this.promptOf(req));
      this.view.overlay.tip = prompt.replace(/\[.*$/, '').replace(/:\s*$/, '');
      signal.addEventListener('abort', () => this.dropRequest(req, reject), { once: true });
      this.view.requestOverlay();
    });
  }

  /**
   * 명령행 입력. interactive: 사람이 명령행·커서 옆에 친 입력(동적 입력의 상대 좌표 기본을 쓴다).
   * 스크립트·AutoLISP·submitInput은 늘 절대 좌표(AutoCAD처럼 동적 입력과 무관)
   */
  private onInput(text: string, interactive = false): void {
    for (const f of this.inputFilters) if (f.input(text, this.request)) return;
    const r = this.request;
    if (!r) {
      if (!text) return;
      // 투명 명령 접두사 '
      void this.run(text);
      return;
    }
    // 전각 숫자·좌표(입력기 전각 모드의 １００，２００·＠１００＜４５)는 반각과 같은 값으로 읽는다(377차 — 바꾼 글이 수·좌표 글자뿐일 때만 — halfwidthNumber).
    // 글도 받는 프롬프트(freeText)는 수를 먼저 받는 프롬프트(preferNumber)일 때만 바꾼 글을 넘기고, 그 밖은 아래 점 읽기에만 쓴다(글 인자는 받은 그대로).
    // 전에는 점 프롬프트는 오류 글이었고, 수 프롬프트는 글 그대로 명령에 가 Number가 NaN — SNAP 간격·MINSERT 축척 등이 조용히 앞 값을 썼다
    const num = halfwidthNumber(text.trim());
    const t = r.kind === 'point' && r.freeText && !r.preferNumber ? text.trim() : num;
    if (r.kind === 'select') {
      if (!t) {
        // 다중(M): 모아 둔 것을 더하고 선택 프롬프트로 돌아간다
        if (r.multiple) {
          const hs = this.expandPick(r.multiple);
          r.multiple = null;
          this.selectStep(r.history, hs, r.remove ? 'remove' : 'add');
          this.cmd.print(`${hs.length}개를 찾음, 총 ${this.active?.selection.size ?? 0}개`);
          if (r.single) r.resolve({ handles: [...(this.active?.selection ?? [])] });
          return;
        }
        r.resolve({ handles: [...(this.active?.selection ?? [])] });
        return;
      }
      // 객체 선택 중에도 투명 명령('FILTER 등)
      if (t.startsWith("'")) {
        void this.run(t.slice(1), undefined, true);
        return;
      }
      const up = t.toUpperCase();
      if (up === 'R' || up === 'REMOVE') {
        r.remove = true;
        this.cmd.setPrompt('객체 제거:');
        return;
      }
      if (up === 'A' || up === 'ADD') {
        r.remove = false;
        this.cmd.setPrompt(r.prompt);
        return;
      }
      const kw = r.keywords.find((k) => k.key.toUpperCase() === up || keywordLabelIs(k.label, t));
      if (kw) {
        r.resolve({ keyword: kw.key });
        return;
      }
      this.cmd.print(`*잘못된 선택* ${SELECT_HELP}`, 'err');
      return;
    }
    // 동적 입력 칸을 잠갔으면 Enter·값으로 그 칸들을 합친 점
    if (r.kind === 'point' && this.dynOn && interactive && this.dyn.locked) {
      const st = this.active;
      const p = st ? this.dyn.resolve(num, r.base, this.cursorWorld, currentUcs(st), st.units.aunits, st.units) : null;
      if (p) {
        if (this.outsideLimits(p)) return;
        this.cmd.print(`${this.promptOf(r)} ${[...this.dyn.locks.filter((x) => x !== null), t].filter(Boolean).join(' ')}`);
        // 거리·각도 칸은 기준점에서 평면으로 잰다: Z는 기준점 그대로(3D 명령의 기준점에 Z가 있을 때)
        const bz = r.base?.z;
        const p3 = r.base && bz !== undefined ? { ...p, z: bz } : p;
        this.lastPoint = p3;
        this.finishPoint(r, { ...App.pointResult(p3), snap: null });
        return;
      }
    }
    if (!t) {
      r.resolve({ enter: true });
      return;
    }
    const up = t.toUpperCase();
    const kw = r.keywords.find((k) => k.key.toUpperCase() === up || keywordLabelIs(k.label, t));
    if (kw) {
      this.cmd.print(`${this.promptOf(r)} ${t}`);
      r.resolve({ keyword: kw.key });
      return;
    }
    if (t.startsWith("'")) {
      void this.run(t.slice(1), undefined, true);
      return;
    }
    if (r.kind === 'point') {
      // 넘치는 수(1e309·400자리·Infinity — Number가 ±Infinity)는 수를 먼저 받는 물음을 지나지 않는다(403차 — 「0보다 큰가」만 보던 TRACE 폭·EXOFFSET 거리 등이
      // 무한 값을 썼다). 글도 받는 물음(freeText — 부른 쪽의 allowText)은 글 그대로 넘기고 읽는 쪽이 거른다(이름 글일 수 있다). 기록 줄에 그 글을 적지 않고 같은 물음을 다시 묻는다
      if (r.preferNumber && !r.freeText && Math.abs(Number(t)) === Infinity) {
        this.cmd.print('숫자 값이 필요합니다.', 'err');
        return;
      }
      // 지수는 e·E 뒤에 부호(+·-)를 붙여도 수(536차 — 과학 단위 표시 꼴 1.55E+01이 글 갈래로 가 기록 줄이 빠졌다; 명령행 좌표는 223차)
      if (r.preferNumber && /^-?[\d.]+(?:e[-+]?\d+)?$/i.test(t)) {
        this.cmd.print(`${this.promptOf(r)} ${ft(t)}`);
        remember(this.recentInputs, t);
        r.resolve({ text: t });
        return;
      }
      // 객체 스냅 재지정(END·FROM·M2P·TT·.X …): 글을 받는 프롬프트에서는 글 그대로
      const ov = r.freeText || r.free ? null : parseOverride(t);
      if (ov) {
        this.cmd.print(`${this.promptOf(r)} ${ft(t)}`);
        void this.applyOverride(r, ov);
        return;
      }
      // 글 입력 물음(rawText — askString)은 좌표 꼴 글(1.00,1·10<45·@1,2)도 아래 글 갈래로 — 점으로 읽어 좌표 글로 되돌리지 않는다(538차)
      const p = r.rawText ? null : this.parsePoint(r, interactive && this.dynOn && r.base ? dynRelative(num) : num);
      if (p) {
        if (this.outsideLimits(p)) return;
        this.cmd.print(`${this.promptOf(r)} ${ft(t)}`);
        remember(this.recentInputs, t);
        this.lastPoint = p;
        this.finishPoint(r, { ...App.pointResult(p), snap: null });
        return;
      }
      if (r.allowText) {
        remember(this.recentInputs, t);
        r.resolve({ text: t });
        return;
      }
      const tc = this.findCommand(t);
      if (tc?.transparent) {
        void this.run(t);
        return;
      }
      this.cmd.print('점이 올바르지 않습니다. 예: 100,50  @20,0  @30<45', 'err');
      return;
    }
    // 객체 프롬프트에서 빈 곳을 받는 요청(emptyPick)은 좌표 입력도 점으로
    if (r.emptyPick) {
      const p = this.parsePoint(null, interactive && this.dynOn && this.lastPoint ? dynRelative(t) : t);
      if (p) {
        this.cmd.print(`${this.promptOf(r)} ${ft(t)}`);
        this.lastPoint = p;
        r.resolve({ point: { x: p.x, y: p.y }, empty: true });
        return;
      }
    }
    this.cmd.print('객체를 선택하거나 옵션을 입력하십시오.', 'err');
  }

  /**
   * 좌표 글 읽기: 현재 UCS(* 로 시작하면 WCS), @는 기준점(없으면 마지막 점)에서, 숫자 하나는 커서 방향 직접 거리.
   * Z: 이 앱의 UCS는 평면 안의 원점·회전뿐이라(Z축 = WCS Z) Z는 그대로 지나간다. 기준점·마지막 점에 Z가 없으면(평면 점)
   * dz를 준 상대 좌표는 고도에서 잰다
   */
  private parsePoint(r: PointRequest | null, t: string): (Pt & { z?: number }) | null {
    const base = r?.base ?? null;
    const dir = this.cursorWorld && base ? { x: this.cursorWorld.x - base.x, y: this.cursorWorld.y - base.y } : null;
    const u = currentUcs(this.active);
    const wcs = t.startsWith('*');
    const conv = !wcs && !isWorld(u);
    const lastW = base ?? this.lastPoint;
    const lastZ = lastW?.z;
    const last = lastW ? { ...(conv ? toUcs(u, lastW) : { x: lastW.x, y: lastW.y }), ...(lastZ !== undefined ? { z: lastZ } : {}) } : null;
    // 극좌표의 각도는 도면 단위의 0 방향(ANGBASE)에서 양의 방향(ANGDIR)으로. 각 자리의 단위 글자 꼴(45d30'·50g·0.7854r — 224차)은
    // 글을 받지 않는 프롬프트만(글을 받는 프롬프트는 그 글을 전처럼 글로 넘긴다)
    const pu = parsePointInput(wcs ? t.slice(1) : t, last, dir && conv ? dirToUcs(u, dir) : dir, this.elevation(), this.active?.units, !r?.allowText);
    if (!pu) return null;
    const w = conv ? toWcs(u, pu) : { x: pu.x, y: pu.y };
    return pu.z === undefined ? w : { ...w, z: pu.z };
  }

  /** 새 객체의 고도(ELEVATION, 배치에서는 PELEVATION — draw.ts currentElevation과 같다). Z를 주지 않은 점의 Z(조회 명령도) */
  elevation(): number {
    const st = this.active;
    const v = st?.doc.header.get(st.isModel === false ? '$PELEVATION' : '$ELEVATION');
    return typeof v === 'number' && Number.isFinite(v) ? v : 0;
  }

  /**
   * 커서 자리의 Z(상태 막대 좌표): 객체에 잡힌 스냅 점이면 그 점의 Z(OSNAPZ 0 — 도움말 "About Using Object Snaps in 3D"),
   * OSNAPZ 1이거나 스냅이 없으면 지금 고도(커서는 고도의 XY 평면 위 — 도움말 ELEV: X·Y만 준 점의 Z가 고도)
   */
  cursorZ(snap: ResolvedPoint['snap']): number {
    return !this.osnapZ && snap?.z !== undefined && Number.isFinite(snap.z) ? snap.z : this.elevation();
  }

  /** 점 결과: point는 평면 좌표만, Z를 정한 입력이면 z(2D 명령은 쓰지 않는다) */
  private static pointResult(p: Pt & { z?: number }): { point: Pt; z?: number } {
    return p.z === undefined ? { point: { x: p.x, y: p.y } } : { point: { x: p.x, y: p.y }, z: p.z };
  }

  /** 점 요청을 점으로 끝낸다(그 요청의 스냅 재지정·임시 추적점도 끝) */
  private finishPoint(r: PointRequest, res: PointResult): void {
    if (this.snapOverride?.req === r) this.snapOverride = null;
    this.snapCycle = null;
    if (this.tempTrack?.req === r) {
      this.tempTrack = null;
      this.refreshAcquired();
    }
    // COORDS 0: 상태 막대 좌표는 점을 지정할 때만(그 점의 절대 좌표 — Z는 준 Z, 커서로 찍은 점이면 그 자리의 Z, 아니면 고도)
    if ('point' in res && this.active && coordsMode() === 0) {
      const p = res.point;
      const at = this.lastResolved && Math.abs(this.lastResolved.x - p.x) < 1e-9 && Math.abs(this.lastResolved.y - p.y) < 1e-9;
      this.ui.setCoords(coordsText(this.active, p, res.z ?? (at ? this.coordsZ : this.elevation()), null));
    }
    r.resolve(res);
  }

  /** 상태 막대 좌표 표시 방식을 돌린다(도움말: 점을 물을 때 좌표 표시를 누르거나 Ctrl+I — COORDS 0 → 1 → 2 → 0) */
  cycleCoords(): void {
    const v = nextCoordsMode(coordsMode());
    setBrowserSysvar('COORDS', v);
    this.cmd.print(COORDS_NOTE[v]);
    const m = this.lastMove;
    if (m && v !== 0) this.onMove(m.w, m.s, m.ev, true);
  }

  /**
   * 객체 스냅 재지정: 스냅은 다음 한 점에만 쓰고, TT는 임시 추적점을 더하고, FROM·M2P·점 필터는 점을 더 물어 그 점으로 끝낸다.
   * 더 묻는 동안 Esc는 명령 전체를 취소한다(AutoCAD와 같다)
   */
  private async applyOverride(r: PointRequest, ov: Override): Promise<void> {
    const back = () => {
      if (r.signal.aborted) return false;
      this.request = r;
      this.cmd.setPrompt(this.promptOf(r));
      this.view.overlay.tip = r.prompt.replace(/\[.*$/, '').replace(/:\s*$/, '');
      this.view.requestOverlay();
      return true;
    };
    if (ov.kind === 'snap') {
      this.snapOverride = { req: r, modes: new Set(ov.modes) };
      // AutoCAD처럼 "대상:"을 묻는다(NON은 원래 프롬프트)
      if (ov.modes.length) this.cmd.setPrompt('대상:');
      if (this.lastMove) this.onMove(this.lastMove.w, this.lastMove.s, this.lastMove.ev, true);
      return;
    }
    try {
      if (ov.kind === 'tt') {
        const q = await this.requestPoint('임시 OTRACK 점 지정:', {}, r.signal);
        if (!back()) return;
        if ('point' in q) {
          if (this.tempTrack?.req !== r) this.tempTrack = { req: r, points: [] };
          this.tempTrack.points.push({ p: q.point, label: '임시 추적점' });
          this.refreshAcquired();
        }
        return;
      }
      const st = this.active;
      const p = await runPointOverride(ov, {
        // 더 묻는 점도 원래 요청처럼 스냅의 Z를 받고(3D 명령), 뷰포트 안 모형 객체에 스냅한다(DIST — 만든 점은 스냅 없는 점이다)
        getPoint: (prompt, o) => this.requestPoint(prompt, { ...(o ?? {}), snapZ: r.snapZ, viewportSnaps: r.viewportSnaps }, r.signal),
        print: (t, c) => this.cmd.print(t, c),
        ucs: currentUcs(st),
        elevation: this.elevation(),
      });
      if (!back()) return;
      if (p) {
        if (this.outsideLimits(p)) return;
        this.lastPoint = p;
        this.finishPoint(r, { ...App.pointResult(p), snap: null });
      }
    } catch (e) {
      // 더 묻는 중에 취소하면 명령도 취소
      if (!(e instanceof CancelError) || r.signal.aborted) return;
      if (this.request === r || !this.request) {
        this.request = null;
        r.reject(new CancelError());
      }
    }
  }

  // -------------------------------------------------------------------------
  // 문서
  // -------------------------------------------------------------------------

  /**
   * 여는 중인 열기 수와 화면에 붙인 여는 중 미리 보기(373차 — 372차 보고 (1)): 열기를 겹치면(예제를 여는 사이 파일 놓기 등) 먼저 끝난 열기가
   * 뒤 열기의 미리 보기를 떼고 바쁨 막을 걷던 것 — 미리 보기는 자기 것일 때만 떼고, 막·시작 화면은 마지막 열기가 끝날 때 걷는다
   */
  private openCount = 0;
  /** 덮개를 쥔 일(플롯 — plot.ts withPlotProgress)의 수: 그 안에서 배치를 그려도 덮개 글·막대를 바꾸거나 걷지 않는다(716차) */
  busyHold = 0;
  private openPreview: LoadPreview | null = null;

  async openFile(name: string, data: ArrayBuffer, input: InputKind = 'local', attempt = beginOpen(input, name.split('.').pop() ?? 'other'), from = 0, sourceUrl?: string): Promise<DocState | null> {
    const size = data.byteLength;
    this.openCount++;
    // from: 앞 일이 막대에서 이미 쓴 몫(주소로 열기의 받기 — 461차 ①: 전에는 받기가 100%까지 채운 뒤 여는 단계가 3%부터 다시 채웠다). 여는 단계는 나머지 몫에
    const at = (v: number) => (v < 0 ? v : from + (1 - from) * v);
    // 첫 도면은 엔진 워커를 받는 동안 모름 꼴(714차 — 전에는 3%, 주소로 열기는 30%에 멈춰 있었다)
    this.ui.setBusy(`${ft(name)} 여는 중…`, at(this.engine.running ? 0 : -1));
    // 점진 빌드: 장면을 만드는 동안 오는 조각을 먼저 그린다(문서·장면이 다 오면 탭을 연다)
    const preview = new LoadPreview(this.view.renderer);
    const showPreview = () => {
      this.ui.showStart(false);
      this.ui.setBusySeeThrough?.(true);
      this.openPreview = preview;
      this.view.setLoadPreview(preview);
    };
    const dropPreview = () => {
      if (this.openPreview !== preview) return;
      this.openPreview = null;
      this.view.setLoadPreview(null);
      this.ui.setBusySeeThrough?.(false);
    };
    // 여는 동안 탭이 꺼지면 다음 시작 때 알린다(openmarker.ts). 지우는 것은 아래 finally
    const opened = markOpening(name, size);
    try {
      const res = await this.engine.open(
        name,
        data,
        (stage, f) => {
          // 「…」까지 한 글로(743차): `${label}…`로 붙이면 사전에 그 열쇠가 없어 다른 언어 화면에서도 여는 동안 한국어로 보였다
          const label = stage === 'read' ? '도면 읽는 중…' : stage === 'fonts' ? '글꼴 받는 중…' : stage === 'build' ? '화면 그리는 중…' : stage === 'scene' || stage === 'document' ? '도면 정보 받는 중…' : '처리 중…';
          this.ui.setBusy(label, at(openShare(stage, f)));
        },
        (part, view) => {
          const first = preview.empty;
          preview.add(part, view);
          if (first && !preview.empty) showPreview();
          this.view.requestRender();
        },
        { width: this.view.width, height: this.view.height },
      );
      dropPreview();
      preview.dispose();
      const st = this.addDocument(res, name, size, sourceUrl);
      await this.openSavedTab(st);
      const w = st.warnings.filter((x) => x.code !== 'entity.not_drawn' || (x.count ?? 0) > 0);
      this.cmd.print(`${ft(name)}: ${res.doc.format.toUpperCase()} ${res.doc.version}, 객체 ${res.doc.entityIndex.size}개, 읽기 ${Math.round(res.readMs)}ms, 그리기 ${Math.round(res.model.ms)}ms`);
      for (const x of w.slice(0, 6)) this.cmd.print(`참고: ${x.message}${x.count ? ` (${x.count})` : ''}`);
      // 배치를 그리는 사이 닫은 도면이면 고리를 돌리지 않는다(713차)
      if (this.docs.includes(st)) this.onOpened?.(st);
      attempt.success();
      return st;
    } catch (e) {
      const info = openErrorInfo(e instanceof EngineError ? e.code : 'internal', e instanceof Error ? e.message : String(e));
      this.reportOpenError(name, info);
      attempt.error(info.code === 'file.empty' ? 'empty' : info.code === 'file.unrecognized' || info.code === 'dwg.unsupported_version' || info.code === 'dwg.encrypted' ? 'unsupported' : 'parse_error');
      return null;
    } finally {
      opened();
      dropPreview();
      preview.dispose();
      if (--this.openCount === 0) {
        this.ui.showStart(!this.active);
        this.ui.setBusy(null);
      }
    }
  }

  /**
   * 열지 못한 까닭과 할 일을 알린다: 명령행에 남기고, 시작 화면이면 그 위의 안내 상자에, 도면을 보는 중이면 알림으로.
   * 알림은 화면 읽기 프로그램이 바로 읽는다(role="alert").
   * size를 받으면(지난번 열기가 끝나지 못한 도면 — 349차) 이름 뒤에 「(1.5 KB)」(화면 언어 꼴 소수점): 안내 상자·알림은 떠 있는 채 언어를 바꾸면
   * 새 꼴로 다시 쓰고(Shell.relang), 명령행 기록 줄은 찍은 때 글 그대로(339차)
   */
  reportOpenError(name: string, info: OpenErrorInfo, size?: number): void {
    const label = () => (size === undefined ? name : `${name} (${formatBytes(size)})`);
    // 알림 글의 이름도 명령행 줄처럼 도면 글 표시로(450차 — 번역 지킴과 방향 가둠: 오른쪽 글자·덮어쓰기가 든 이름이 뒤 「 — 까닭」을 뒤집지 않게)
    const text = openErrorText(ft(label()), info);
    this.errorNoticed = true;
    try {
      this.cmd.print(`${ft(label())} — ${info.message}`, 'err');
    } finally {
      this.errorNoticed = false;
    }
    this.cmd.print(info.hint);
    if (!this.active && this.ui.showOpenError) this.ui.showOpenError(name, info, size);
    else toast(size === undefined ? text : () => openErrorText(ft(label()), info), 'error', 9000);
  }

  /**
   * 도면 파일을 받지 못했을 때(예제 도면·주소 ?open= — Shell.openSample·openUrl): 오류 알림과 같은 글을 명령행 기록에도 남긴다(281차 — 전에는 알림뿐이라
   * 280차 수 한도에 밀리거나 시간이 지나 사라지면 무슨 일이었는지 남지 않았다). 열기 실패처럼 그 줄은 보기 모드의 명령 밖 오류 알림(270차)으로 또 띄우지 않는다.
   * 할 일 안내가 없는 글이라 시작 화면 안내 상자(showOpenError)는 쓰지 않는다. hint(413차 — 망·메모리 실패의 있는 안내 글)가 있으면 열기 실패처럼
   * 다음 줄에 남기고 알림은 두 줄로(줄마다 사전 글이라 다른 언어에서도 옮겨진다). action이 있으면 알림에 그 단추(다른 사이트 파일을 받지 못함 — 「원래 주소 열기」,
   * 단추 든 알림이라 누르거나 닫을 때까지 남는다)
   */
  reportFetchError(text: string, ms?: number, hint?: string, action?: ToastAction): void {
    this.errorNoticed = true;
    try {
      this.cmd.print(text, 'err');
    } finally {
      this.errorNoticed = false;
    }
    if (hint) this.cmd.print(hint);
    // 단추는 있을 때만 넘긴다(단추 없는 알림의 부름 인자는 전과 같은 셋)
    toast(hint ? `${text}\n${hint}` : text, 'error', ms, ...((action ? [action] : []) as [ToastAction?]));
  }

  /**
   * 워커가 읽었거나 받아 둔 문서를 탭으로 연다. sourceUrl: 주소로 받은 도면의 받은 주소(「링크 복사」) — 692차: 탭을 열기(activate) 전에 적는다
   * (전에는 열기가 끝난 뒤 셸이 적어, activate 때 주소 줄 맞추기가 링크 도면도 「주소의 링크 파일 아님」으로 셌다)
   */
  addDocument(res: OpenResult, name: string, size: number, sourceUrl?: string): DocState {
    const st = new DocState(res.docId, res.doc, name, size, res.readMs);
    if (sourceUrl !== undefined) st.sourceUrl = sourceUrl;
    try {
      st.addScene(this.view.renderer, res.model, MODEL_SPACE);
    } catch (e) {
      // 첫 장면을 올리다 메모리가 모자라면(381차) 탭을 열지 않으니 워커가 만든 그 문서를 닫을 곳이 없다 — 여기서 그 번호로 닫는다(368차 꼴)
      this.engine.closeDoc(res.docId);
      throw e;
    }
    this.edits.attach(st);
    bindCommitHooks(this, st);
    this.docs.push(st);
    this.activate(st);
    this.initialView(st);
    void this.loadFonts(st);
    return st;
  }

  /**
   * 도면을 저장할 때의 탭으로 연다(713차): $TILEMODE 0이면 활성 배치(*Paper_Space — 마지막으로 본 배치). 전에는 늘 모형 탭으로 열었다. AutoCAD는 도면을
   * 마지막으로 저장한 보기로 연다(Autodesk 「AutoCAD drawings always open in the model space although it was last saved in the Layout」 — 작업공간 설정이
   * 덮을 때만 모형). 보기 링크(#view=)는 이 뒤에 적용돼 이기고, 배치를 그리지 못하면 모형 탭에 남는다.
   * 그 배치에 그림이 없고(layoutHasDrawing — 객체도, 모형을 비추는 뷰포트도 없음) 모형에는 있으면 모형 탭에 둔다: 결정(2026-12-16 — 원칙: 연 도면이
   * 빈 화면으로 보이지 않게) — 713차 전의 WBLOCK(객체)은 원본의 $TILEMODE 0을 남긴 채 배치를 비웠다
   */
  async openSavedTab(st: DocState): Promise<void> {
    const lay = st.doc.header.get('$TILEMODE') === 0 ? st.layoutFor(PAPER_SPACE) : undefined;
    const model = !!st.doc.blocks.get(MODEL_SPACE)?.entities.length;
    if (!lay || this.active !== st || (model && !layoutHasDrawing(st.doc, lay, model))) return;
    try {
      await this.setSpace(PAPER_SPACE);
    } catch (e) {
      this.reportFailure(e);
    }
  }

  private loadFonts(st: DocState): Promise<void> {
    let p = this.fontsReady.get(st);
    if (!p) {
      const usage = collectTextUsage(st.doc);
      p = usage.needsOutline ? Promise.all([this.fontLib.require(usage.codes), this.fontLib.requireLatin(usage.latin)]).then(() => undefined).catch(() => undefined) : Promise.resolve();
      p.then(() => this.pickers.clear());
      this.fontsReady.set(st, p);
    }
    return p;
  }

  /**
   * 저장된 *Active 뷰가 범위와 겹치고 충분히 크면 그 화면, 아니면 전체 보기. 세로 휴대폰 폭에서는 늘 전체 보기(747차 — 저장된 화면은 데스크톱 비율이라
   * 도면 양옆이 잘린 채 열렸다. 보기 모드는 처음 볼 때 이미 이렇게 맞춘다 — ui/mobileview.ts fitted)
   */
  private initialView(st: DocState): void {
    // *Active가 여럿이면 타일 뷰포트로 연다
    if (st.doc.vports.filter((v) => v.name.toUpperCase() === '*ACTIVE').length > 1 && this.onVportsChanged) {
      this.onVportsChanged(st);
      if (st.tiles) return;
    }
    const vp = st.doc.vports.find((v) => v.name.toUpperCase() === '*ACTIVE');
    const b = st.scenes.get(MODEL_SPACE)?.bounds;
    const phone = this.view.width <= PHONE_WIDTH && this.view.width < this.view.height;
    if (!phone && vp && b && vp.height > 0 && Number.isFinite(vp.center.x)) {
      const aspect = vp.aspect > 0 ? vp.aspect : this.view.width / this.view.height;
      const hw = (vp.height * aspect) / 2;
      const hh = vp.height / 2;
      const ext = Math.max(b.maxX - b.minX, b.maxY - b.minY);
      const overlaps = !(vp.center.x + hw < b.minX || vp.center.x - hw > b.maxX || vp.center.y + hh < b.minY || vp.center.y - hh > b.maxY);
      if (overlaps && vp.height >= ext * 0.02 && vp.height <= ext * 50) {
        this.view.zoomRect(vp.center.x - hw, vp.center.y - hh, vp.center.x + hw, vp.center.y + hh, false, 0);
        return;
      }
    }
    this.view.zoomExtents(false);
  }

  /** 전체 보기(메뉴·단추). 장면 범위는 편집 뒤 다시 그리기 전까지 옛 값이라 다시 그리기를 먼저 끝낸다 */
  async zoomToExtents(): Promise<void> {
    const st = this.active;
    if (st) await this.edits.flush(st);
    // 다시 그리기를 기다리는 사이 다른 도면 탭을 골랐으면 그 도면의 화면은 그대로(449차 — 앞 도면의 전체 보기가 고른 도면을 맞췄다)
    if (this.active === st) this.view.zoomExtents();
  }

  activate(st: DocState | null): void {
    this.cancel(true);
    this.active = st;
    this.view.setState(st);
    this.hoverHandle = null;
    this.ui.showStart(!st);
    this.ui.refreshTabs();
    this.ui.refreshLayouts();
    this.ui.refreshStatus();
    this.ui.refreshPalette();
    this.refreshSelectionOverlay();
    // 창 제목은 탭 글과 같은 저장 이름 + 사이트 이름(361차 — filetext.ts docTitle). 시작 화면은 og:title(번역층 metadata()가 언어마다 다시 쓴다)
    document.title = st ? docTitle(st.saveName)
      : document.querySelector<HTMLMetaElement>('meta[property="og:title"]')?.content ?? 'OpenCAD DWG·DXF';
    this.onActivated?.(st);
    for (const f of this.activated) f();
  }

  /** 문서 닫기(저장하지 않은 변경이 있으면 먼저 묻는다) */
  async close(st: DocState, force = false): Promise<boolean> {
    if (!force && st.session?.dirty) {
      const answer = await ask(ft(st.saveName), '저장하지 않은 변경이 있습니다. 닫기 전에 저장할까요?', [
        { label: '저장', value: 'save', primary: true },
        { label: '저장 안 함', value: 'discard' },
        { label: '취소', value: 'cancel' },
      ]);
      if (answer === 'cancel' || answer === null) return false;
      if (answer === 'save') {
        this.activate(st);
        await this.run('QSAVE');
        if (st.session.dirty) return false;
      }
    }
    this.closeNow(st);
    return true;
  }

  /** 객체 위 풍선말(하이퍼링크 등). 없으면 null */
  hoverTip: ((handle: string) => string | null) | null = null;
  /** Ctrl+클릭한 객체를 처리했으면 true(하이퍼링크 열기) */
  linkClick: ((handle: string) => boolean) | null = null;

  /** 문서를 닫은 뒤(자동 저장본 지우기 등) */
  onClosed: ((st: DocState) => void) | null = null;

  private closeNow(st: DocState): void {
    const i = this.docs.indexOf(st);
    if (i < 0) return;
    this.docs.splice(i, 1);
    // 고친 채 버리고 닫은 도면이 마지막 고친 도면이면 떠나기 경고를 뗀다(387차)
    this.syncLeaveGuard();
    this.onClosed?.(st);
    this.edits.detach(st);
    st.dispose(this.view.renderer);
    // 그 도면의 깊이 확대 장면(GPU 버퍼·표시 목록)도 놓는다(395차 — 전에는 다음 화면 바뀜까지, 마지막 도면이면 그대로 남았다)
    for (const d of [this.view.detail, ...this.view.layoutDetails.values()]) if (d?.docId === st.docId) dropDetails(this);
    for (const k of [...this.pickers.keys()]) if (k.startsWith(`${st.docId}:`)) this.pickers.delete(k);
    if (this.active === st) this.activate(this.docs[Math.min(i, this.docs.length - 1)] ?? null);
    else this.ui.refreshTabs();
  }

  /** 공간 장면이 없으면 워커에서 그려 온다 */
  async ensureScene(st: DocState, space: string): Promise<void> {
    const key = tableKey(space);
    if (st.scenes.has(key)) return;
    let p = st.buildPending.get(key);
    if (!p) {
      // 얼마나 걸릴지 모른다(714차). 여는 중(713차 — 저장할 때의 배치 탭)이면 걷는 것은 열기가
      if (!this.busyHold) this.ui.setBusy('배치 그리는 중…', -1);
      p = this.engine
        .build(st.docId, key)
        .then((msg) => {
          // 그리는 사이 그 도면을 닫았으면(373차 — 372차 보고 (3)) 닫은 도면에 장면(GPU 버퍼)을 만들지 않고 「취소」로 끝낸다:
          // 닫기(closeNow)가 이미 장면을 모두 놓았고, 기다리던 명령(BEDIT·PLOT·MVIEW 등)이 닫은 도면으로 이어 가지 않게(setSpace는 차례 번호로 조용히)
          if (!this.docs.includes(st)) throw new CancelError();
          st.addScene(this.view.renderer, msg, key);
          expandXrefBounds(this, st, key);
        })
        .finally(() => {
          st.buildPending.delete(key);
          if (!this.openCount && !this.busyHold) this.ui.setBusy(null);
        });
      st.buildPending.set(key, p);
    }
    await p;
  }

  /** MSPACE에서 뷰포트 확대·이동: 뷰를 곧바로 바꾸고, 멈추면 한 번의 편집(명령 취소 한 단계)으로 기록한다 */
  private vpViewPending: { st: DocState; layout: string; before: ViewportEntity; timer: number; hand: boolean } | null = null;

  private onViewportView(vp: ViewportEntity, patch: Pick<ViewportEntity, 'viewHeight' | 'viewCenter'>, hand = false): void {
    const st = this.active;
    if (!st?.msVp) return;
    let p = this.vpViewPending;
    if (p && (p.st !== st || p.before.handle !== vp.handle)) {
      this.flushViewportView();
      p = null;
    }
    if (!p) p = this.vpViewPending = { st, layout: st.msVp.layout, before: { ...vp, viewCenter: { ...vp.viewCenter } }, timer: 0, hand };
    p.hand &&= hand;
    vp.viewHeight = patch.viewHeight;
    vp.viewCenter = { ...patch.viewCenter };
    clearTimeout(p.timer);
    p.timer = window.setTimeout(() => this.flushViewportView(), 500);
  }

  /** 미뤄 둔 뷰포트 뷰 변경을 기록한다 */
  flushViewportView(): void {
    const p = this.vpViewPending;
    if (!p) return;
    this.vpViewPending = null;
    clearTimeout(p.timer);
    // 그사이 닫은 도면이면 확정하지 않는다(365차 — 미룸을 거두는 자리에 도면 닫기가 없어 0.5초 안에 닫으면 닫은 도면의 편집 세션에 썼다)
    if (!this.docs.includes(p.st)) return;
    const cur = p.st.doc.entityIndex.get(p.before.handle);
    if (!cur || cur.type !== 'VIEWPORT') return;
    const after = { ...cur, viewCenter: { ...cur.viewCenter } };
    // 지금 객체는 이미 바뀌어 있으므로 원래 값으로 되돌린 뒤 편집으로 적용한다
    Object.assign(cur, { viewHeight: p.before.viewHeight, viewCenter: p.before.viewCenter });
    p.st.session.commit({ label: 'ZOOM', ops: [{ kind: 'modify', block: p.layout, before: p.before, after }], viewByHand: p.hand });
  }

  /** 배치의 뷰포트로 들어가 모형을 다룬다(MSPACE). 비틀린 뷰포트는 아직 못 들어간다 */
  enterViewport(st: DocState, vp: ViewportEntity): boolean {
    if (vp.twistAngle) {
      this.cmd.print('비틀린 뷰포트는 아직 모형 공간으로 들어갈 수 없습니다.', 'err');
      return false;
    }
    const layout = st.msVp?.layout ?? st.space;
    if (!st.layoutFor(layout) || layout === MODEL_SPACE) return false;
    this.flushViewportView();
    if (st.msVp?.handle === vp.handle) return true;
    this.cancel(true);
    st.msVp = { layout, handle: vp.handle };
    st.space = MODEL_SPACE;
    st.selection.clear();
    this.view.setState(st);
    this.ui.refreshLayouts();
    this.ui.refreshStatus();
    this.ui.refreshPalette();
    this.refreshSelectionOverlay();
    return true;
  }

  /** 뷰포트에서 나와 종이 공간으로(PSPACE) */
  exitViewport(st: DocState): void {
    if (!st.msVp) return;
    this.flushViewportView();
    this.cancel(true);
    st.space = st.msVp.layout;
    st.msVp = null;
    st.selection.clear();
    this.view.setState(st);
    this.ui.refreshLayouts();
    this.ui.refreshStatus();
    this.ui.refreshPalette();
    this.refreshSelectionOverlay();
  }

  /**
   * 워커가 편집을 적용하지 못했을 때(80차): 워커 문서를 지금 메인 문서로 바꾸고 모든 공간을 다시 그린다.
   * 전에는 워커 오류를 버려, 반쯤 적용된 워커 문서로 다시 그린 장면과 저장 파일이 화면의 도면과 어긋났다(78차 결함)
   */
  private resyncWorkerDoc(docId: number, message: string): void {
    const st = this.docs.find((d) => d.docId === docId);
    if (!st) return;
    console.error('OpenCAD: worker edit failed, resyncing the document', message);
    this.engine.replace(docId, st.doc);
    this.edits.rebuildEverything(st);
    toast('도면 처리 모듈이 편집을 적용하지 못해 지금 도면으로 다시 맞췄습니다.', 'warn', 8000);
  }

  /** 공간 바꾸기 차례 번호(372차 — setSpace) */
  private spaceSeq = 0;

  /**
   * 모형·배치 전환. 차례 번호(372차): 공간 장면을 그리는(기다리는) 사이 또 바꾸거나(탭 연타·Ctrl+PgUp/PgDn) 다른 도면 탭을 고르면,
   * 늦게 끝난 앞 바꾸기는 버리고(마지막 것이 이김 — 전에는 앞 것이 새 공간을 덮거나 다른 도면 화면을 앞 도면으로 바꿨다) 그 실패도 알리지 않는다.
   * byUser: 사용자가 바꿈(trySetSpace — 배치 탭·Ctrl+PgUp/PgDn·탭 메뉴·보기 링크). 명령이 스스로 부르면(-PLOT·COMPARE·LAYOUT …) 입력을 기다리지 않고 도는
   * 그 명령 자신을 끊지 않는다(458차 — 전에는 그 명령이 취소되어 뒤 물음이 곧 거절되고 비교는 조용히 버려졌다)
   */
  async setSpace(space: string, byUser = false): Promise<void> {
    const st = this.active;
    if (!st) return;
    const seq = ++this.spaceSeq;
    const stale = () => seq !== this.spaceSeq || this.active !== st;
    const key = tableKey(space);
    if (st.msVp) {
      this.flushViewportView();
      const lay = st.msVp.layout;
      st.msVp = null;
      st.space = lay;
      if (key === lay) {
        this.view.setState(st);
        this.ui.refreshLayouts();
        this.ui.refreshStatus();
        return;
      }
    }
    if (st.space === key) return;
    if (st.blockEdit) {
      await this.closeBlockEditor(true);
      if (stale() || st.space === key) return;
    }
    // 사용자가 바꿈·명령 밖·입력을 기다리는 명령은 전처럼 취소, 도는 명령이 스스로 부른 것은 그 명령을 그대로 둔다
    if (byUser || !this.running || this.request) this.cancel(true);
    try {
      await this.ensureScene(st, key);
    } catch (e) {
      if (stale()) return;
      throw e;
    }
    if (stale()) return;
    st.space = key;
    if (key !== MODEL_SPACE && st.layoutFor(key)) st.lastLayout = key;
    st.selection.clear();
    this.view.setState(st);
    if (!st.cameras.has(key)) this.view.zoomExtents(false);
    this.ui.refreshLayouts();
    this.ui.refreshStatus();
    this.ui.refreshPalette();
    this.refreshSelectionOverlay();
  }

  /**
   * 명령 밖에서 공간 바꾸기(372차 — 371차 보고 (2): 배치 탭 누르기·Ctrl+PgUp/PgDn·탭 메뉴·보기 링크·하이퍼링크): 그 공간 그리기(엔진 build)에 실패해도
   * 거부를 흘리지 않고 명령 안에서 실패한 것과 같은 줄로 알린다(reportFailure). 공간·탭은 실패 전 그대로(setSpace는 그린 뒤에만 바꾼다). 실패면 false
   */
  async trySetSpace(space: string): Promise<boolean> {
    try {
      await this.setSpace(space, true);
      return true;
    } catch (e) {
      this.reportFailure(e);
      return false;
    }
  }

  /** 명령 밖 일의 실패를 명령 안 실패(run의 catch)와 같은 「오류: …」 줄로(보기 모드는 명령 밖 오류 알림 — 270차). 취소는 조용히 */
  reportFailure(e: unknown): void {
    if (e instanceof CancelError) return;
    console.error(e);
    this.cmd.print(failureLine(e, (m) => `오류: ${m}`), 'err');
  }

  // -------------------------------------------------------------------------
  // 깊이 확대: 보이는 영역을 지금 확대에 맞는 정밀도로 다시 나눈다(AutoCAD의 재생성과 같은 일)
  // -------------------------------------------------------------------------

  private detailTimer = 0;

  scheduleDetail(): void {
    clearTimeout(this.detailTimer);
    this.detailTimer = window.setTimeout(() => this.updateDetail(), 250);
  }

  private updateDetail(): void {
    // 강조한 그림도 새 장면의 자리에 맞춘다
    if (updateDetails(this, this.active) && this.active?.selection.size) this.refreshSelectionOverlay();
  }

  /** 강조할 형상: 화면을 덮은 세부 장면이 있으면 그 장면의 것(보이는 선과 같은 자리 — 757차), 아니면 고르기 형상 */
  private markGeometry(p: Picker, handle: string): OverlayGeom {
    const st = this.active;
    const d = st && st.selection.size <= 200 ? shownDetail(this, st) : null;
    const box = d?.scene.boxOf(handle);
    if (!d || !box) return p.geometry(handle);
    // 숨긴 테두리는 장면에 없다
    const { segs, seen, endless } = p.geometry(handle);
    const g = { ...expandDisplayList(d.scene.source, box), ...(endless ? { endless } : {}) };
    return seen === undefined ? g : { ...g, segs: g.segs.concat(segs.slice(seen)) };
  }

  /** 객체 숨기기·격리(HIDEOBJECTS·ISOLATEOBJECTS): 이 객체들을 그리지도 고르지도 않는다. 빈 목록이면 모두 보인다 */
  setHiddenObjects(st: DocState, handles: Iterable<string>): void {
    st.hiddenObjects.clear();
    for (const h of handles) st.hiddenObjects.add(h);
    st.hiddenVersion++;
    for (const h of st.hiddenObjects) st.selection.delete(h);
    this.engine.hide(st.docId, [...st.hiddenObjects]);
    dropDetails(this);
    this.edits.rebuildEverything(st);
    this.ui.refreshStatus();
    this.refreshSelectionOverlay();
    for (const f of this.edited) f();
  }

  /** 블록 편집기 열기: 블록 정의를 공간처럼 열어 그리기·수정 명령으로 고친다 */
  async openBlockEditor(name: string): Promise<boolean> {
    const st = this.active;
    if (!st) return false;
    const key = tableKey(name);
    const blk = st.doc.blocks.get(key);
    if (!blk) return false;
    if (st.blockEdit) await this.closeBlockEditor(true);
    this.cancel(true);
    st.blockEdit = { name: blk.name, key, back: st.space, depth: st.session.depth };
    await this.ensureScene(st, key);
    st.space = key;
    st.selection.clear();
    this.view.setState(st);
    if (!st.cameras.has(key)) this.view.zoomExtents(false);
    this.ui.refreshLayouts();
    this.ui.refreshStatus();
    this.ui.refreshPalette();
    this.refreshSelectionOverlay();
    return true;
  }

  /** 블록 편집기 닫기. save가 거짓이면 연 뒤의 변경을 되돌린다 */
  async closeBlockEditor(save: boolean): Promise<void> {
    const st = this.active;
    const be = st?.blockEdit;
    if (!st || !be) return;
    this.cancel(true);
    if (!save) while (st.session.depth > be.depth && st.session.undo());
    await this.edits.flush(st);
    st.blockEdit = null;
    st.space = be.back;
    st.scenes.get(be.key)?.dispose(this.view.renderer);
    st.scenes.delete(be.key);
    st.edits.get(be.key)?.overlay?.dispose(this.view.renderer);
    st.edits.delete(be.key);
    st.cameras.delete(be.key);
    this.resetPicker(st, be.key);
    st.selection.clear();
    this.view.setState(st);
    this.ui.refreshLayouts();
    this.ui.refreshStatus();
    this.ui.refreshPalette();
    this.refreshSelectionOverlay();
  }

  picker(): Picker | null {
    const st = this.active;
    return st ? this.pickerFor(st, st.space) : null;
  }

  /** 공간 하나의 고르기(도면 공간의 뷰포트 안 모형 스냅은 모형 공간 것을 쓴다) */
  pickerFor(st: DocState, space: string): Picker | null {
    const scene = st.scenes.get(space);
    if (!scene) return null;
    const key = `${st.docId}:${space}`;
    let p = this.pickers.get(key);
    if (!p) {
      p = new Picker(st.doc, scene.entities, this.text, space, this.pdfPages, this.imageKeys, scene.source);
      p.xrefs = xrefPicks(st, space);
      p.underlays = pdfSnaps(this);
      p.live = { version: () => st.layerVersion, layers: st.layers, vpFrozen: () => (space === MODEL_SPACE && st.msVp ? st.vpFrozenNames : undefined) };
      this.pickers.set(key, p);
      const ed = st.edits.get(space);
      if (ed) {
        for (const h of ed.hidden) p.exclude.add(h);
        p.extra = ed.overlay ? [...ed.overlay.entities] : [];
        p.extraLines = ed.overlay?.source ?? null;
      }
    }
    return p;
  }

  /** 편집 뒤 고르기 상태(제외·추가 객체)를 맞춘다 */
  updatePicker(st: DocState, space: string, changed: Iterable<string>): void {
    const p = this.pickers.get(`${st.docId}:${space}`);
    if (!p) return;
    const ed = st.spaceEdits(space);
    p.exclude.clear();
    for (const h of ed.hidden) p.exclude.add(h);
    p.extra = ed.overlay ? [...ed.overlay.entities] : [];
    p.extraLines = ed.overlay?.source ?? null;
    p.invalidate(changed);
  }

  resetPicker(st: DocState, space: string): void {
    this.pickers.delete(`${st.docId}:${space}`);
  }

  /** 블록 정의가 바뀌었다: 그 문서의 고르기 형상을 다시 짓게 한다(752차) */
  blocksEdited(st: DocState): void {
    for (const [k, p] of this.pickers) if (k.startsWith(`${st.docId}:`)) p.blocksEdited();
  }

  /** 변경을 한 번의 명령으로 적용한다(명령 취소 단위) */
  commit(label: string, ops: EditOp[]): void {
    const st = this.active;
    if (!st || !ops.length) return;
    st.session.commit({ label, ops });
  }

  entity(handle: string): Entity | undefined {
    return this.active?.doc.entityIndex.get(handle);
  }

  // -------------------------------------------------------------------------
  // 선택
  // -------------------------------------------------------------------------

  /** 고를 수 있는 객체만 남기는 고리(참조 편집: 작업 세트에 없는 객체 잠금) */
  selectionFilter: ((handles: string[]) => string[]) | null = null;

  setSelection(handles: Iterable<string>, mode: 'replace' | 'add' | 'remove' = 'replace'): void {
    const st = this.active;
    if (!st) return;
    if (mode !== 'remove' && this.selectionFilter) handles = this.selectionFilter([...handles]);
    if (mode === 'replace') st.selection.clear();
    for (const h of handles) {
      if (mode === 'remove') st.selection.delete(h);
      else st.selection.add(h);
    }
    // 객체를 고르면 고른 표 셀은 풀린다(셀과 객체를 함께 고르지 않는다)
    if (st.selection.size) for (const s of this.subSelections) if (s.active()) s.clear();
    this.refreshSelectionOverlay();
    this.ui.refreshPalette(true);
    this.ui.refreshStatus();
  }

  clearSelection(): void {
    this.setSelection([], 'replace');
  }

  /** 휴대폰 보기 모드 켜고 끄기: 켜면 진행 중 명령을 그만두고 그립을 치운다 */
  setViewOnly(on: boolean): void {
    if (this.viewOnly === on) return;
    this.viewOnly = on;
    // 여기까지가 편집 화면의 단계(251차 — 보기 모드의 Ctrl+Z·Y는 그 위만). 보기 모드에서 여는 도면은 기록이 없어 모두 보기 모드의 단계다
    if (on) for (const d of this.docs) if (d.session) this.viewFloor.set(d.session, { undo: d.session.undoTop(), redo: d.session.redoTop() });
    if (on && this.running) this.cancel();
    this.refreshSelectionOverlay();
    this.view.requestOverlay();
    // 열린 팔레트(도면층 시트 안내 등)를 그 모드로 다시 그린다(246차)
    this.ui?.refreshPalette();
  }

  /**
   * 설정을 다시 읽어 화면(view.prefs·선택 상자)에 넣는다. name: 바뀐 변수 — 지금 보이는 그립·미리보기를 그에 맞게 고친다
   * (없으면 처음 읽기)
   */
  applySettings(name?: string): void {
    const before = this.settings.autosnap;
    this.settings = readSettings(optionValue);
    const v = this.view;
    v.prefs = this.settings;
    if (!name || name === 'PICKBOX') v.overlay.pickbox = this.settings.pickbox;
    if (!name || name === 'POLARADDANG') this.polarAdd = polarAddList(browserSysvarText('POLARADDANG'));
    if (!name) return;
    if (name === 'POLARMODE' || name === 'POLARANG' || name === 'POLARADDANG') {
      // 추적 방식이 바뀌면 기다리던 획득을 버린다(자동 ↔ Shift)
      this.updateAcquire(null);
      this.ui?.refreshStatus();
    }
    if (name === 'AUTOSNAP') {
      // 추적 비트(8·16)는 F10·F11과 같은 상태: 어디서 바꿨든(F10·F11·상태 막대·DSETTINGS·OPTIONS·변수 입력·setvar) 같은 값을 본다
      const as = this.settings.autosnap;
      // 직교와 극좌표 추적은 함께 켤 수 없다(극좌표를 켜면 직교를 끈다)
      if (polarTrackOn(as) && !polarTrackOn(before)) this.ortho = false;
      if (!objectTrackOn(as) && objectTrackOn(before)) this.clearTracking();
      this.ui?.refreshStatus();
    }
    if (name === 'GRIPS' || name === 'GRIPSIZE') {
      this.clearGripHover();
      if (!gripsOn(this.settings.grips)) {
        this.hotGrips = [];
        v.overlay.hotGrips = [];
      }
      this.refreshSelectionOverlay();
    } else if (name === 'SELECTIONPREVIEW') {
      this.clearHover();
      v.overlay.preview = [];
    }
    v.requestOverlay();
  }

  /** 직교(F8). 켜면 극좌표 추적을 끈다(AutoCAD: 둘은 함께 켤 수 없다) */
  get orthoOn(): boolean {
    return this.ortho;
  }

  set orthoOn(on: boolean) {
    this.ortho = on;
    if (on && this.polarOn) this.polarOn = false;
  }

  /** 극좌표 추적(F10): AUTOSNAP 8과 같은 상태라 이 브라우저에 저장된다(AutoCAD는 레지스트리). 켜면 직교를 끈다 */
  get polarOn(): boolean {
    return polarTrackOn(this.settings.autosnap);
  }

  set polarOn(on: boolean) {
    if (on) this.ortho = false;
    this.setTracking({ polar: on });
  }

  /** 객체 스냅 추적(F11): AUTOSNAP 16과 같은 상태(이 브라우저에 저장) */
  get otrackOn(): boolean {
    return objectTrackOn(this.settings.autosnap);
  }

  set otrackOn(on: boolean) {
    this.setTracking({ otrack: on });
  }

  /** 극좌표 추적 설정(POLARMODE·POLARANG·POLARADDANG — 이 브라우저) */
  get polar(): PolarSettings {
    return { mode: this.settings.polarMode, inc: this.settings.polarAng, add: this.polarAdd };
  }

  /**
   * 그리는 명령(LINE·PLINE)이 선분을 하나 그렸다: 그 끝의 진행 방향(라디안)을 상대 극좌표(POLARMODE 1)의 0도 방향으로 둔다.
   * AutoCAD 제도 설정 도움말의 "마지막으로 그린 세그먼트". 문서마다 따로
   */
  noteSegment(dir: number): void {
    if (this.active && Number.isFinite(dir)) this.lastSegment.set(this.active, dir);
  }

  /** 지금 문서에서 마지막으로 그린 선분의 방향(없으면 null) */
  lastSegmentDir(): number | null {
    return this.active ? (this.lastSegment.get(this.active) ?? null) : null;
  }

  /** AUTOSNAP의 추적 비트를 바꾼다(바뀌면 onSysvarChange → applySettings가 화면·상태 막대를 맞춘다) */
  private setTracking(v: { polar?: boolean; otrack?: boolean }): void {
    const cur = browserSysvar('AUTOSNAP');
    const next = withTracking(cur, v);
    if (next !== cur) setBrowserSysvar('AUTOSNAP', next);
    // 구독이 없는 환경에서도 값이 맞게
    if (this.settings.autosnap !== next) this.applySettings('AUTOSNAP');
  }

  refreshSelectionOverlay(): void {
    const st = this.active;
    const o = this.view.overlay;
    o.selection = [];
    o.grips = [];
    this.gripList = [];
    o.cells = st && !this.viewOnly ? this.subSelections.flatMap((s) => (s.active() ? s.overlay() : [])) : [];
    if (st && st.selection.size) {
      const p = this.picker();
      if (p) {
        let n = 0;
        for (const h of st.selection) {
          if (n++ > 3000) break;
          o.selection.push(this.markGeometry(p, h));
        }
        // 그립(GRIPS 0이면 보이지도, 누르지도 않는다. 보기 모드도 없다)
        if (st.selection.size <= 200 && gripsOn(this.settings.grips) && !this.viewOnly) {
          // 객체별 그립(편집 커널): 누르면 그립 편집(신축·이동·회전·축척·대칭)
          for (const h of st.selection) {
            const e = st.doc.entityIndex.get(h);
            if (!e) continue;
            try {
              // 여러 단 문자: 묶음 그립(위치·단 폭·간격·높이 — 묶음의 다른 단은 그립 없음)
              const cols = e.type === 'MTEXT' ? columnGripsFor(this, e, st.selection) : null;
              for (const g of cols ?? gripPoints(e, st.doc)) this.gripList.push({ handle: h, id: g.id, point: g.point });
            } catch {
              /* 그립이 없는 객체 */
            }
            if (e.type === 'INSERT') {
              try {
                for (const g of dynGrips(st.doc, e)) this.gripList.push({ handle: h, id: g.id, point: g.point });
              } catch {
                /* 동적 블록 정의를 읽지 못함 */
              }
            }
            if (this.gripList.length > 2000) break;
          }
          o.grips = this.gripList.map((g) => g.point);
        }
      }
    } else if (st && !this.viewOnly && gripsOn(this.settings.grips)) {
      // 고른 부분(표 셀 — 29차)의 그립: 객체 그립과 같은 모양
      for (const s of this.subSelections) if (s.active() && s.grips) o.grips.push(...s.grips());
    }
    this.view.requestOverlay();
  }

  /** 누른 자리의 부분 고르기 그립(표 셀 — 29차): 명령·고른 객체가 없을 때만. 그립 고르기 거리는 객체 그립과 같다(터치는 두 배) */
  private subGripAt(w: Pt, touch = false): { s: SubSelection; i: number } | null {
    const st = this.active;
    if (!st || st.selection.size || this.viewOnly || this.request || this.running || !gripsOn(this.settings.grips)) return null;
    const px = this.view.pixelSize();
    const tol = gripPickRadius(this.settings.gripSize, touch) * px;
    // 객체 고르기 허용 거리(onClick과 같다 — 터치는 세 배)
    const pickTol = this.pickTolerance(touch);
    for (const s of this.subSelections) {
      if (!s.active() || !s.gripAt) continue;
      const i = s.gripAt(w, tol, pickTol, touch);
      if (i >= 0) return { s, i };
    }
    return null;
  }

  /** 마우스 아래 객체의 강조를 지운다(다음 움직임에 다시 고른다). 편집으로 도형이 바뀐 뒤에도 부른다(edits.ts — 745차) */
  clearHover(): void {
    if (this.hoverHandle) {
      this.hoverHandle = null;
      this.view.overlay.hover = null;
      this.view.requestOverlay();
    }
  }

  // -------------------------------------------------------------------------
  // 화면 입력
  // -------------------------------------------------------------------------

  /** 지금 점 요청에서 쓸 객체 스냅(재지정이 있으면 그것, 객체 스냅이 꺼져 있으면 null) */
  private snapModesFor(r: Request | null): ReadonlySet<SnapKind> | null {
    if (r?.kind !== 'point' || r.free) return null;
    if (this.snapOverride?.req === r) return this.snapOverride.modes;
    if (r.snaps) return r.snaps;
    return this.osnapOn ? this.snapModes : null;
  }

  /** 스냅·추적·직교를 적용한 점(동적 입력 칸을 잠갔으면 그 값에 묶는다) */
  private resolvePoint(w: Pt): ResolvedPoint {
    const r = this.request;
    if (r?.kind !== 'point' || r.free) return { p: w, snap: null };
    return this.dynLock(r, this.resolveRaw(r, w));
  }

  private resolveRaw(r: PointRequest, w: Pt): ResolvedPoint {
    const st = this.active!;
    const pk = this.picker();
    const modes = this.snapModesFor(r);
    this.lastSnaps = [];
    // 배치의 도면 공간에서 뷰포트에 보이는 모형 객체에도 스냅하는 요청(DIST — vpsnap.ts)
    const vpModel = r.viewportSnaps && !st.isModel && !st.msVp && modes?.size ? this.pickerFor(st, MODEL_SPACE) : null;
    if ((pk || vpModel) && modes?.size) {
      // 조준창(APERTURE, 픽셀). 보지 못하고 손가락으로 찍은 점은 두 배
      const aperture = this.settings.aperture * this.view.pixelSize() * (this.blindTouch ? 2 : 1);
      // Tab으로 도는 중이면 Tab을 누른 자리의 후보 목록을 그대로 쓴다(커서가 조준창 밖으로 나가면 처음부터)
      const cyc = this.snapCycle;
      if (cyc && (cyc.req !== r || Math.hypot(w.x - cyc.at.x, w.y - cyc.at.y) > aperture)) this.snapCycle = null;
      let list = this.snapCycle?.list;
      if (!list) {
        const scores = new Map<SnapPoint, number>();
        const own = pk ? findSnaps(st.doc, pk, w, aperture, modes, r.base, { ext: this.extAnchors, par: this.parDirs.map((d) => d.dir), deferTan: r.deferTan, deferTanLines: r.deferTanLines }, scores) : [];
        const vps = vpModel ? viewportSnaps(st.doc, layoutXfs(st.doc, st.layoutFor(st.displaySpace)), vpModel, st.layers, w, aperture, modes, r.base, scores) : [];
        list = mergeSnaps(own, vps, scores, aperture, (s) => st.doc.entityIndex.get(s.on?.[0]?.at(-1) ?? s.handle ?? '')?.type === 'DIMENSION');
      }
      this.lastSnaps = list;
      const s = this.snapCycle ? list[this.snapCycle.i % list.length] : list[0];
      if (s) {
        const p = { x: s.x, y: s.y };
        // 연장선·평행은 정렬선을 함께 보인다
        const track = s.lines?.length ? { p, lines: s.lines, tip: SNAP_NAMES[s.kind] ?? '' } : undefined;
        return { p, snap: { p, kind: s.kind, handle: s.handle, handle2: s.handle2, ...(s.on ? { on: s.on } : {}), ...(s.deferred ? { deferred: true, piece: s.piece } : {}), ...(s.z !== undefined ? { z: s.z } : {}), ...(s.viewport ? { viewport: s.viewport } : {}) }, track };
      }
    }
    // 확장 지점: 객체 스냅이 없으면 고리가 추적·격자 스냅·직교를 대신할 수 있다(등각투영 제도)
    for (const f of this.pointFilters) {
      const res = f.resolve(w, { base: r.base, acquired: this.acquired });
      if (res) return res;
    }
    const tol = 8 * this.view.pixelSize();
    const fmt = (v: number) => formatLength(v, st.units);
    // Shift를 누르는 동안 직교를 뒤집는다(켜져 있으면 끄고, 꺼져 있으면 켠다)
    const ortho = this.orthoOn !== this.shiftHeld;
    // 극좌표 각도는 도면 단위의 0 방향(UCS X축 + ANGBASE)에서 ANGDIR 쪽으로(절대), POLARMODE 1이면 마지막으로 그린 선분에서(상대).
    // 증분 각도의 배수와 POLARMODE 4면 추가 각도. 툴팁 각도는 그 0 방향에서 같은 쪽으로 재서 AUNITS·AUPREC로 보인다
    const ua = currentUcs(st).angle;
    const ps = this.polar;
    const units = st.units;
    const cw = clockwise(units);
    const polarActive = this.polarOn && !ortho;
    const pref = polarReference(ps.mode, ua, this.lastSegmentDir(), angleBase(units));
    const pa = polarActive ? polarDirections(ps, pref.ref, cw) : null;
    const ptip: PolarTip = { ref: pref.ref, cw, angle: (a) => trackAngleText(a, units, pref.relative), label: pref.relative ? '상대 극좌표' : '극좌표' };
    // 획득점: 객체 스냅 추적이 켜져 있으면 획득한 점, 임시 추적점(TT)은 꺼져 있어도
    const temp = this.tempTrack?.req === r ? this.tempTrack.points : [];
    const acq = [...(this.otrackOn ? this.acquired : []), ...temp];
    if (acq.length) {
      // 획득점에서는 수평·수직(POLARMODE 2이고 극좌표 추적 중이면 극좌표 추적 설정의 각도 — 절대 극좌표와 같은 0 방향). 툴팁은 절대 각도
      const atip: PolarTip = { ref: ua + angleBase(units), cw, angle: (a) => trackAngleText(a, units, false) };
      const t = objectTrack(acq, w, otrackDirections(ps, polarActive, ua, units), tol, r.base, pa, fmt, atip, ptip);
      if (t) return { p: t.p, snap: null, track: t };
    }
    if (r.base && pa) {
      const t = polarTrack(r.base, w, pa, tol, fmt, ptip);
      if (t) return { p: t.p, snap: null, track: t };
    }
    // 격자 스냅(객체 스냅·추적이 먼저)
    if (this.snapOn) w = this.snapToGrid(w);
    if (r.base && ortho) {
      // 직교는 UCS 축 방향
      const u = currentUcs(st);
      const d = dirToUcs(u, { x: w.x - r.base.x, y: w.y - r.base.y });
      const keep = Math.abs(d.x) >= Math.abs(d.y) ? { x: d.x, y: 0 } : { x: 0, y: d.y };
      const c = Math.cos(u.angle);
      const sn = Math.sin(u.angle);
      return { p: { x: r.base.x + keep.x * c - keep.y * sn, y: r.base.y + keep.x * sn + keep.y * c }, snap: null };
    }
    return { p: w, snap: null };
  }

  /** 동적 입력 칸을 잠갔으면 점을 그 값(거리·각도 또는 X·Y)에 묶는다 */
  private dynLock(r: PointRequest, res: ResolvedPoint): ResolvedPoint {
    const st = this.active;
    if (!st || !this.dynOn || !this.dyn.locked) return res;
    return { p: this.dyn.constrain(r.base, res.p, currentUcs(st), st.units.aunits, st.units), snap: null };
  }

  /**
   * 객체 스냅 추적점 획득: 스냅점 위에 잠시 머물면 획득(다시 머물면 해제). POLARMODE 8이면 머무는 것으로는 얻지 않고
   * Shift를 누른 채 스냅점을 지나거나 스냅점 위에서 Shift를 누르면 바로 얻는다(AutoCAD "Shift 키를 눌러 획득")
   */
  private updateAcquire(snap: { p: Pt; kind: SnapKind } | null): void {
    const c = this.acqCandidate;
    if (!snap || !this.otrackOn || this.request?.kind !== 'point') {
      if (c) clearTimeout(c.timer);
      this.acqCandidate = null;
      this.shiftAcq = null;
      return;
    }
    const p = snap.p;
    const label = SNAP_NAMES[snap.kind] ?? '점';
    if (shiftAcquire(this.settings.polarMode)) {
      if (c) clearTimeout(c.timer);
      this.acqCandidate = null;
      if (!this.shiftHeld) {
        this.shiftAcq = null;
        return;
      }
      if (this.shiftAcq && samePt(this.shiftAcq, p)) return;
      this.shiftAcq = p;
      this.toggleAcquired(p, label);
      return;
    }
    if (c && Math.abs(c.p.x - snap.p.x) < 1e-9 && Math.abs(c.p.y - snap.p.y) < 1e-9) return;
    if (c) clearTimeout(c.timer);
    this.acqCandidate = { p, timer: window.setTimeout(() => this.toggleAcquired(p, label), 450) };
  }

  /** 획득점을 더하거나(이미 있으면) 뺀다. 일곱 개까지(오래된 것부터 버린다) */
  private toggleAcquired(p: Pt, label: string): void {
    const i = this.acquired.findIndex((a) => Math.abs(a.p.x - p.x) < 1e-9 && Math.abs(a.p.y - p.y) < 1e-9);
    if (i >= 0) this.acquired.splice(i, 1);
    else {
      this.acquired.push({ p, label });
      if (this.acquired.length > 7) this.acquired.shift();
    }
    this.refreshAcquired();
    this.view.requestOverlay();
  }

  /**
   * 연장선(EXT)·평행(PAR) 획득: 선·호·열린 폴리선의 끝점 위에 잠시 머물면 연장선 획득점, 기준점이 있을 때 선분 위에 머물면 평행 방향.
   * 같은 끝점·방향은 한 번만, 연장선은 네 개·평행은 두 개까지(오래된 것부터 버린다)
   */
  private updateExtPar(w: Pt): void {
    const r = this.request;
    const modes = this.snapModesFor(r);
    const pk = this.picker();
    const wantExt = !!modes?.has('ext');
    const wantPar = !!modes?.has('par') && r?.kind === 'point' && !!r.base;
    if (!pk || (!wantExt && !wantPar)) return this.dropExtCandidate();
    const ap = this.settings.aperture * this.view.pixelSize();
    const a = wantExt ? findExtAnchor(pk, w, ap, this.active!.doc) : null;
    const d = !a && wantPar ? segmentDirAt(this.active!.doc, pk, w, ap * 0.6) : null;
    const key = a ? `e${a.p.x},${a.p.y}` : d ? `p${d.dir.x.toFixed(9)},${d.dir.y.toFixed(9)}` : '';
    if (!key) return this.dropExtCandidate();
    if (this.extCandidate?.key === key) return;
    this.dropExtCandidate();
    this.extCandidate = {
      key,
      timer: window.setTimeout(() => {
        this.extCandidate = null;
        if (this.request !== r) return;
        if (a && !this.extAnchors.some((x) => samePt(x.p, a.p))) {
          this.extAnchors.push(a);
          if (this.extAnchors.length > 4) this.extAnchors.shift();
        }
        if (d && !this.parDirs.some((x) => Math.abs(x.dir.x * d.dir.y - x.dir.y * d.dir.x) < 1e-9)) {
          this.parDirs.push(d);
          if (this.parDirs.length > 2) this.parDirs.shift();
        }
        this.refreshAcquired();
        this.view.requestOverlay();
      }, 400),
    };
  }

  private dropExtCandidate(): void {
    if (this.extCandidate) clearTimeout(this.extCandidate.timer);
    this.extCandidate = null;
  }

  /** 획득점 표시(+): 객체 스냅 추적·임시 추적점·연장선·평행. 같은 점(끝점을 추적과 연장선이 함께 얻음)은 + 하나 */
  private refreshAcquired(): void {
    const temp = this.tempTrack && this.tempTrack.req === this.request ? this.tempTrack.points : [];
    const all = [...this.acquired.map((a) => a.p), ...temp.map((a) => a.p), ...this.extAnchors.map((a) => a.p), ...this.parDirs.map((d) => d.at)];
    this.view.overlay.acquired = all.filter((p, i) => !all.slice(0, i).some((q) => samePt(p, q)));
  }

  private clearTracking(): void {
    this.acquired = [];
    if (this.acqCandidate) clearTimeout(this.acqCandidate.timer);
    this.acqCandidate = null;
    this.extAnchors = [];
    this.parDirs = [];
    this.dropExtCandidate();
    this.view.overlay.acquired = [];
    this.view.overlay.tracks = [];
  }

  /** Shift를 누르고 뗄 때(키보드): 임시 직교가 바로 보이게 마지막 커서 점을 다시 해석한다 */
  private setShift(on: boolean): void {
    if (this.shiftHeld === on) return;
    this.shiftHeld = on;
    const m = this.lastMove;
    if (m && this.request?.kind === 'point') this.onMove(m.w, m.s, m.ev, true);
  }

  /** 동적 입력 칸(점 요청, 동적 입력이 켜져 있고 숫자·글 프롬프트가 아닐 때) */
  private updateDynFields(p?: Pt): void {
    const o = this.view.overlay;
    const r = this.request;
    const st = this.active;
    const q = p ?? this.lastResolved ?? this.cursorWorld;
    if (!st || !this.dynOn || r?.kind !== 'point' || r.allowText || r.free || !o.cursor || !q) {
      o.dynFields = null;
      return;
    }
    o.dynFields = this.dyn.fields(r.base, q, this.cmd.input.value, currentUcs(st), (v) => formatLength(v, st.units), st.units);
  }

  /** 마지막으로 해석한 커서 점(동적 입력 칸) */
  private lastResolved: Pt | null = null;
  /** 커서 자리의 Z(상태 막대 좌표 — COORDS 0이 찍은 점에 쓴다) */
  private coordsZ = 0;

  private onMove(w: Pt, s: Pt, ev: PointerEvent, fromKey = false): void {
    const o = this.view.overlay;
    // 터치는 커서가 없다. 정밀 조준(길게 누르기) 중에는 손가락 위 십자선을 마우스 커서처럼 쓴다
    const aiming = this.view.aiming;
    o.cursor = ev.pointerType === 'touch' && !aiming ? null : s;
    this.cursorWorld = w;
    this.lastMove = { w, s, ev };
    if (!fromKey) this.shiftHeld = ev.shiftKey;
    const st = this.active;
    if (!st) return;
    const r = this.request;
    if (r?.kind === 'point') this.updateExtPar(w);
    const { p, snap, track } = this.resolvePoint(w);
    this.lastResolved = p;
    o.snap = snap;
    // AutoSnap 마그넷(AUTOSNAP 4): 잡은 스냅점에 십자선을 붙인다. 끄면 표식기만 스냅점에 보이고 십자선은 커서 자리
    if (snap && o.cursor) o.cursor = magnetCursor(o.cursor, this.view.worldToScreen(snap.p.x, snap.p.y), this.settings.autosnap);
    o.tracks = track ? track.lines.map((l) => ({ from: l.from, dir: l.dir })) : [];
    this.updateAcquire(snap);
    if (r?.kind === 'point' && r.free) {
      o.tip = null;
      if (o.cursor) r.free(w, { shift: this.shiftHeld, touch: ev.pointerType === 'touch' });
    } else if (r?.kind === 'point') {
      // 끌기 미리보기(DRAGMODE)가 꺼져 있으면 명령의 미리보기 대신 기준점 고무줄만
      const drag = this.dragPreviewOn(r);
      o.rubber = r.rubber && drag ? r.rubber(p, snap) : r.base ? [{ pts: [r.base.x, r.base.y, p.x, p.y], dashed: false }] : [];
      o.ghost = r.ghost && drag ? r.ghost(p, snap) : [];
      this.updateDynFields(p);
      // 툴팁: 객체 스냅 이름(AUTOSNAP 2), 추적 거리·각도(AUTOSNAP 32). 끄면 그 자리에 보통 문구
      const as = this.settings.autosnap;
      if (snap && showSnapTip(as)) o.tip = snap.deferred ? '지연된 접점' : (SNAP_NAMES[snap.kind] ?? null);
      else if (track && !snap && showTrackTip(as)) o.tip = track.tip;
      else if (r.tip) o.tip = r.tip(p);
      else if (!this.dynOn) o.tip = null;
      else if (r.base && !o.dynFields) {
        const d = Math.hypot(p.x - r.base.x, p.y - r.base.y);
        let a = (Math.atan2(p.y - r.base.y, p.x - r.base.x) * 180) / Math.PI;
        if (a < 0) a += 360;
        o.tip = `${formatLength(d, st.units)} < ${dirDegText(a, 1)}°`;
      } else o.tip = r.prompt.replace(/\[.*$/, '').replace(/:\s*$/, '');
    }
    if (this.windowStart) {
      o.windowRect = { a: this.windowStart.screen, b: s };
      this.updateSelectPreview();
    }
    // 상태 막대 좌표(도움말 COORDS — coords.ts): 1은 절대 좌표 X, Y, Z(Z도 절대 값), 2는 점을 물을 때 기준점에서 상대 극좌표,
    // 0은 점을 지정할 때만(finishPoint). 이 앱의 UCS는 평면 안의 원점·회전뿐이라 Z는 WCS Z 그대로
    this.coordsZ = this.cursorZ(snap);
    const cm = coordsMode();
    if (cm !== 0) this.ui.setCoords(coordsText(st, p, this.coordsZ, cm === 2 && r?.kind === 'point' ? r.base : null));
    // 다기능 그립: 선택한 객체의 그립 위(명령 없음)
    if (!r && !this.running && !this.press) this.updateGripHover(w, ev);
    // 선택 미리보기(가만히 있을 때)
    if (!r && !this.windowStart && !this.press && (ev.pointerType !== 'touch' || aiming)) {
      clearTimeout(this.hoverTimer);
      this.hoverTimer = window.setTimeout(() => this.updateHover(w), 40);
    } else if (r?.kind === 'entity' || r?.kind === 'select') {
      clearTimeout(this.hoverTimer);
      this.hoverTimer = window.setTimeout(() => this.updateHover(w), 30);
    }
    this.view.requestOverlay();
  }

  // ------------------------------------------------------------------------- 다기능 그립

  /** 커서 근처의 그립(그립 상자보다 2픽셀 넉넉히 — GRIPSIZE 5에서 6픽셀, 터치는 두 배) */
  private gripAt(w: Pt, touch = false): { handle: string; id: string; point: Pt } | null {
    if (!this.gripList.length) return null;
    const gt = gripPickRadius(this.settings.gripSize, touch) * this.view.pixelSize();
    let best: { handle: string; id: string; point: Pt } | null = null;
    let bd = Infinity;
    for (const g of this.gripList) {
      const d = Math.hypot(g.point.x - w.x, g.point.y - w.y);
      if (d <= gt && d < bd) {
        bd = d;
        best = g;
      }
    }
    return best;
  }

  /**
   * 그립 위에 커서가 오면 분홍, 약 0.5초 머물면 다기능 그립 메뉴(항목이 있고 GRIPMULTIFUNCTIONAL 비트 2일 때).
   * 메뉴는 그립에서 멀어지면 닫는다
   */
  private updateGripHover(w: Pt, ev: PointerEvent): void {
    const g = ev.pointerType !== 'touch' && this.active?.selection.size ? this.gripAt(w) : null;
    const cur = this.hoverGrip;
    if (g && cur && samePt(cur.point, g.point)) return;
    if (cur) {
      clearTimeout(cur.timer);
      if (cur.shown) {
        // 커서를 메뉴로 옮기는 동안은 둔다
        if (!g && Math.hypot(w.x - cur.point.x, w.y - cur.point.y) <= 40 * this.view.pixelSize()) return;
        closeMenu();
      }
    }
    if (!g && !cur) return;
    const cx = ev.clientX;
    const cy = ev.clientY;
    // 커서를 올리면 뜨는 메뉴는 GRIPMULTIFUNCTIONAL 비트 2일 때만(오른쪽 클릭 메뉴는 늘)
    const menu = gripHoverMenu(this.settings.gripMultifunctional);
    this.hoverGrip = g ? { point: g.point, shown: false, timer: menu ? window.setTimeout(() => this.showGripMenu(g.point, cx, cy), 500) : 0 } : null;
    this.view.overlay.hoverGrip = g ? g.point : null;
    this.view.requestOverlay();
  }

  private clearGripHover(): void {
    if (this.hoverGrip) clearTimeout(this.hoverGrip.timer);
    this.hoverGrip = null;
    if (this.view.overlay.hoverGrip) {
      this.view.overlay.hoverGrip = null;
      this.view.requestOverlay();
    }
  }

  /** 그 점의 그립들에 고리(App.gripMenuProviders)가 붙인 메뉴 항목(같은 이름은 한 번) */
  gripMenuItems(point: Pt): ContextMenuItem[] {
    const st = this.active;
    if (!st) return [];
    const out: ContextMenuItem[] = [];
    const seen = new Set<string>();
    for (const g of this.gripList) {
      if (!samePt(g.point, point)) continue;
      const e = st.doc.entityIndex.get(g.handle);
      if (!e) continue;
      for (const pv of this.gripMenuProviders) {
        for (const it of pv.items(g, e, st) ?? []) {
          if (seen.has(it.label)) continue;
          seen.add(it.label);
          out.push({ label: it.label, run: () => void it.run() });
        }
      }
    }
    return out;
  }

  private showGripMenu(point: Pt, x: number, y: number): void {
    const h = this.hoverGrip;
    if (!h || !samePt(h.point, point) || this.request || this.running) return;
    const items = this.gripMenuItems(point);
    if (!items.length) return;
    h.shown = true;
    this.view.el.title = '';
    // 누르지 않고 뜨는 메뉴: 치던 자리(명령행 등)의 초점을 메뉴로 옮기지 않는다(262차 — 누르기·오른쪽 클릭으로 연 메뉴만 옮김)
    showContextMenu(x + 6, y + 6, items, { hover: true });
  }

  /** 이 점 요청에서 명령의 끌기 미리보기(ghost·rubber)를 보이는지: 자동(2)이거나, 켜기(1)이고 이 요청에서 DRAG를 입력했을 때 */
  private dragPreviewOn(r: PointRequest): boolean {
    const m = this.dragPreviewMode ? this.dragPreviewMode() : 2;
    return m === 2 || (m === 1 && this.dragFor === r);
  }

  /** DRAG: 지금(마지막) 점 요청에서 끌기 미리보기를 보인다(DRAGMODE 켜기일 때 쓴다) */
  dragPreviewNow(): void {
    this.dragFor = this.lastPointRequest;
    this.view.requestOverlay();
  }

  private updateHover(w: Pt): void {
    const pk = this.picker();
    if (!pk) return;
    const tol = this.view.overlay.pickbox * this.view.pixelSize();
    // 화면의 번호 위에서는 누르면 그 번호다(789차): 아래의 객체를 강조하지 않는다
    const h = this.idle && this.lastMove && this.view.overlay.hit?.(this.lastMove.s, false, false) ? null : pk.pick(w.x, w.y, tol);
    // 객체 요청(viewportPick)에서 배치 객체가 없으면 뷰포트에 보이는 모형 객체를 종이 위치에 강조한다
    const r = this.request;
    const vp = !h && r?.kind === 'entity' ? this.viewportPickAt(r, w, tol) : null;
    const key = vp ? `vp:${vp.pick.viewport.handle}:${vp.pick.handle}` : h;
    if (key === this.hoverHandle) return;
    this.hoverHandle = key;
    // 호버 강조는 선택 미리보기(SELECTIONPREVIEW)가 켜져 있을 때만(하이퍼링크 툴팁은 그대로)
    const show = previewOn(this.settings.selectionPreview, !!this.request || !!this.running);
    if (vp) {
      const st = this.active!;
      const model = this.pickerFor(st, MODEL_SPACE);
      const g = model && throughViewport(vp.vx, model, st.layers).geometry(vp.pick.handle);
      this.view.overlay.hover = show && g ? geometryToPaper(vp.vx, g) : null;
      this.view.el.title = '';
    } else {
      this.view.overlay.hover = show && h && !this.active?.selection.has(h) ? this.markGeometry(pk, h) : null;
      this.view.el.title = h && this.hoverTip && !this.request ? (this.hoverTip(h) ?? '') : '';
    }
    this.view.requestOverlay();
  }

  /**
   * 객체 요청(viewportPick)에서 배치 객체가 없는 자리: 배치의 도면 공간이면 단일 뷰포트에 보이는 모형 객체(vpsnap.viewportPick)와
   * 그 뷰포트 변환. 모형 공간·뷰포트 안 모형 공간(MSPACE)·블록 편집기에서는 null(전과 같다)
   */
  private viewportPickAt(r: EntityRequest, w: Pt, tol: number): { pick: ViewportPick; vx: ViewportXf } | null {
    return r.viewportPick ? this.viewportObjectAt(w, tol) : null;
  }

  /**
   * 배치의 도면 공간에서 종이 점 w(허용 거리 tol, 종이 단위)에 단일 뷰포트로 보이는 모형 객체와 그 뷰포트 변환(vpsnap.viewportPick).
   * 객체 요청의 viewportPick과 스마트 치수 DIM의 마우스 아래 객체(24차)가 쓴다. 모형 공간·MSPACE·블록 편집기에서는 null
   */
  viewportObjectAt(w: Pt, tol: number): { pick: ViewportPick; vx: ViewportXf } | null {
    const st = this.active;
    if (!st || st.isModel || st.msVp) return null;
    const model = this.pickerFor(st, MODEL_SPACE);
    if (!model) return null;
    const vxs = layoutXfs(st.doc, st.layoutFor(st.displaySpace));
    const pick = viewportPick(vxs, model, st.layers, w, tol);
    const vx = pick && vxs.find((v) => v.vp.handle === pick.viewport.handle);
    return pick && vx ? { pick, vx } : null;
  }

  /** 종이 좌표의 점이 든 뷰포트(가장 앞) */
  viewportAt(st: DocState, p: Pt): ViewportEntity | null {
    const lay = st.layoutFor(st.displaySpace);
    if (!lay) return null;
    const vps = layoutViewports(st.doc, lay);
    for (let i = vps.length - 1; i >= 0; i--) {
      const v = vps[i]!;
      if (Math.abs(p.x - v.center.x) <= v.width / 2 && Math.abs(p.y - v.center.y) <= v.height / 2) return v;
    }
    return null;
  }

  /**
   * 누른 자리의 객체를 고르는 허용 거리(도면 단위): PICKBOX 화면 px, 손가락은 세 배(손가락이 가려 정확히 누르기 어렵다).
   * 누르기(onClick)·표 셀 그립(subGripAt)·두 번 누르기(onDblClick — 268차)가 같은 거리를 쓴다
   */
  private pickTolerance(touch: boolean): number {
    return this.view.overlay.pickbox * this.view.pixelSize() * (touch ? 3 : 1);
  }

  /** 마지막으로 누른 것의 허용 거리(도면 단위): 고른 블록 참조 안에서 누른 자리의 객체를 찾을 때 쓴다(774차 — measurepick.ts) */
  pickedTolerance(): number {
    return this.pickTolerance(this.lastClickTouch);
  }

  private onClick(w: Pt, s: Pt, ev: PointerEvent): void {
    closeMenu();
    this.press = null;
    this.lastClickTouch = ev.pointerType === 'touch';
    const st = this.active;
    if (!st) return;
    if (st.msVp) {
      // MSPACE: 활성 뷰포트 밖을 누르면 그 자리의 뷰포트를 활성으로(없으면 무시)
      const pp = this.view.paperPoint(s.x, s.y);
      const at = this.viewportAt(st, pp);
      if (!at) return;
      if (at.handle !== st.msVp.handle) {
        if (this.request) {
          this.flushViewportView();
          if (!at.twistAngle) st.msVp.handle = at.handle;
          this.view.requestRender();
          this.view.requestOverlay();
        } else this.enterViewport(st, at);
        return;
      }
    }
    const r = this.request;
    // 화면에 띄운 번호(789차)가 그 아래의 객체보다 먼저다. 명령이 도는 동안과 창으로 고르는 동안은 아니다
    if (this.idle && !this.windowStart && this.view.overlay.hit?.(s, this.lastClickTouch, true)) {
      this.clearHover();
      return;
    }
    if (r?.kind === 'point') {
      this.shiftHeld = ev.shiftKey;
      this.blindTouch = ev.pointerType === 'touch' && !this.view.aiming;
      let resolved: ResolvedPoint;
      try {
        resolved = this.resolvePoint(w);
      } finally {
        this.blindTouch = false;
      }
      const { p, snap } = resolved;
      // 스냅 재지정(NON 말고)·요청의 스냅이 잡히지 않은 곳이면 다시 묻는다
      const ov = this.snapOverride?.req === r ? this.snapOverride.modes : r.snaps;
      if (ov?.size && !snap && !(this.dynOn && this.dyn.locked)) {
        this.cmd.print('객체 스냅 점을 찾지 못했습니다. 다시 지정하십시오.', 'err');
        return;
      }
      if (r.free) {
        this.finishPoint(r, { point: p, ...(ev.shiftKey ? { shift: true } : {}), ...(ev.pointerType === 'touch' ? { touch: true } : {}) });
        return;
      }
      if (this.outsideLimits(p)) return;
      // 스냅의 Z를 받는 요청(snapZ — LINE·CIRCLE 중심·3DPOLY·3DFACE)은 객체에 잡힌 스냅 점의 Z를 받는다(OSNAPZ 0).
      // OSNAPZ 1이면 그 Z를 지금 고도로 바꾼다(Z 없이 — 명령이 고도를 쓴다). 그 밖의 점·요청은 Z 없이(고도)
      const z = r.snapZ && !this.osnapZ && snap?.z !== undefined ? snap.z : undefined;
      this.lastPoint = z === undefined ? p : { ...p, z };
      this.finishPoint(r, { point: p, ...(z !== undefined ? { z } : {}), snap: snap ? { kind: snap.kind, handle: snap.handle, handle2: snap.handle2, ...(snap.on ? { on: snap.on } : {}), ...(snap.deferred ? { deferred: true, piece: snap.piece } : {}), ...(snap.viewport ? { viewport: snap.viewport } : {}) } : null, ...(ev.shiftKey ? { shift: true } : {}), ...(ev.ctrlKey || ev.metaKey ? { ctrl: true } : {}) });
      return;
    }
    const pk = this.picker();
    if (!pk) return;
    const tol = this.pickTolerance(ev.pointerType === 'touch');
    const shift = ev.shiftKey ? { shift: true as const } : {};
    if (r?.kind === 'entity') {
      const h = pk.pick(w.x, w.y, tol);
      // 배치 객체가 먼저, 없으면(viewportPick) 단일 뷰포트에 보이는 모형 객체
      const vp = h ? null : this.viewportPickAt(r, w, tol);
      if (h) r.resolve({ handle: h, point: w, ...shift });
      else if (vp) r.resolve({ handle: vp.pick.handle, point: w, viewport: vp.pick.viewport, ...shift });
      else if (r.emptyPick) {
        this.lastPoint = w;
        r.resolve({ point: w, empty: true, ...shift });
      }
      return;
    }
    if (r?.kind === 'select') {
      if (this.windowStart?.viaClick) {
        this.finishWindow(this.windowStart.screen, s, ev, r.remove);
        return;
      }
      const pickIt = (h: string) => {
        this.clearHover();
        // 다중(M): 강조 없이 모았다가 Enter로 더한다
        if (r.multiple) {
          if (!r.multiple.includes(h)) r.multiple.push(h);
          this.cmd.print('1개를 찾음');
          return;
        }
        // PICKADD: 1·2 더하기(Shift 빼기), 0 바꾸기(Shift 더하기)
        this.pickedInSelect(r, this.expandPick([h]), pickMode(this.settings.pickadd, { shift: ev.shiftKey, removing: r.remove }));
      };
      if (this.cycleMenu(pk, w, tol, ev, pickIt)) return;
      const h = pk.pick(w.x, w.y, tol);
      if (h) {
        pickIt(h);
        return;
      }
      // 빈 곳: 창 선택 시작(PICKAUTO 1). 끄면 W·C 같은 선택 방식을 쳐야 한다
      if (!autoWindow(this.settings.pickauto, true)) {
        this.cmd.print(`*잘못된 선택* ${SELECT_HELP}`, 'err');
        return;
      }
      this.windowStart = { screen: s, world: w, viaClick: true };
      this.previewAt = 0;
      this.view.overlay.windowRect = { a: s, b: s };
      this.view.requestOverlay();
      return;
    }
    // 선택
    if (this.windowStart?.viaClick) {
      this.finishWindow(this.windowStart.screen, s, ev);
      return;
    }
    // 두 번 누르기의 두 번째 누르기로 칠 거리(화면 px): 마우스·펜은 4, 손가락은 손가락 톡 고르기 거리(위 tol)와 같은 PICKBOX × 3(267차 —
    // README 표 셀 「휴대폰은 두 번 톡」: 첫 톡이 셀을 고르면 손가락 위·아래 그립 띠가 셀 안을 덮어, 4px 넘게 떨어진 두 번째 톡이 그립 편집을 시작하고
    // 뒤따르는 dblclick은 명령 중이라 편집기를 열지 않았다)
    const dblR = ev.pointerType === 'touch' ? Math.max(4, this.view.overlay.pickbox * 3) : 4;
    // 그립: 누르면 그립 편집, Shift+클릭은 핫 그립 더하기·빼기(보기 모드는 그립이 없다)
    if (!r && !this.viewOnly && st.selection.size && this.gripList.length && !this.busyCommand) {
      const g = this.gripAt(w, ev.pointerType === 'touch');
      // 방금 객체를 고른 클릭과 같은 자리를 곧바로 다시 누르면 두 번 누르기다(AutoCAD처럼 그립 편집 대신 dblclick이 맡는다)
      const lp = this.lastPickClick;
      if (g && !ev.shiftKey && lp && isDoubleClickFollowUp(lp, performance.now(), s, dblR)) {
        this.lastPickClick = null;
        return;
      }
      if (g) {
        // 그립을 누른 누르기는 고르기 누르기와의 짝을 쓴다(267차 — 두 번 누르기는 바로 이은 두 누르기: 그립 편집을 취소한 뒤 0.5초 안의
        // 손가락 톡이 넓어진 거리로 앞 고르기 톡과 짝지어지지 않게)
        this.lastPickClick = null;
        this.clickGrip(g.point, ev.shiftKey);
        return;
      }
    }
    // 고른 표 셀의 그립(29차): 누르면 그 그립 편집. Shift+누르기는 셀 범위 넓히기(아래), 방금 셀을 고른 누르기의 두 번째 누르기는 두 번 누르기(셀 편집)
    const sg = !ev.shiftKey && !this.busyCommand ? this.subGripAt(w, ev.pointerType === 'touch') : null;
    if (sg) {
      const lp = this.lastPickClick;
      if (lp && isDoubleClickFollowUp(lp, performance.now(), s, dblR)) {
        this.lastPickClick = null;
        return;
      }
      this.lastPickClick = null;
      this.clearHover();
      sg.s.gripPress?.(sg.i, w);
      return;
    }
    const h = pk.pick(w.x, w.y, tol);
    // Ctrl+클릭: 확장 지점(연관 배열 항목 고르기 등)이 먼저, 그다음 하이퍼링크를 따라간다
    if (h && (ev.ctrlKey || ev.metaKey) && !r && (this.entityClickHandlers.some((f) => f.click(h, w)) || this.linkClick?.(h))) return;
    // 부분 고르기(표 셀 — 28차): 셀 안(격자선에서 먼 자리)을 누르면 그 셀을 고른다. 맡지 않은 자리를 누르면 고른 셀은 풀린다
    if (!r && !this.viewOnly && !this.running) {
      const opt = { shift: ev.shiftKey, touch: ev.pointerType === 'touch', tol };
      if (this.subSelections.some((f) => f.click(w, h, opt))) {
        this.clearHover();
        // 같은 자리를 곧바로 다시 누르면(두 번 누르기) 막 생긴 셀 그립을 눌러도 그립 편집으로 가지 않게
        this.lastPickClick = { time: performance.now(), screen: s };
        return;
      }
      this.clearSubSelections();
    }
    const pickIt = (h: string) => {
      // 보기 모드는 누른 그 하나만(정보 카드는 고른 것이 하나일 때 — README 휴대폰 보기). 그룹(PICKSTYLE)·여러 단 문자 묶음으로 넓히지 않는다:
      // 보기 모드에는 묶음으로 할 일(옮기기·복사·그립)이 없다(245차 — 전에는 그룹에 든 객체를 누르면 묶음 전체를 골라 카드가 뜨지 않았다)
      const hs = this.viewOnly ? [h] : this.expandPick([h]);
      // PICKADD 1·2: 더하기(Shift로 누르면 고른 것은 빼고 아니면 더한다), 0: 바꾸기(Shift 더하기·빼기). 보기 모드는 누른 것 하나(정보 카드)
      this.setSelection(hs, this.viewOnly ? 'replace' : pickMode(this.settings.pickadd, { shift: ev.shiftKey, selected: st.selection.has(h) }));
      this.clearHover();
      if (!r) this.lastPickClick = { time: performance.now(), screen: s };
    };
    if (h && this.cycleMenu(pk, w, tol, ev, pickIt)) return;
    if (h) {
      pickIt(h);
      return;
    }
    if (ev.pointerType === 'touch') {
      this.clearSelection();
      return;
    }
    // 빈 곳: 창 선택 시작(클릭-클릭, PICKAUTO 4)
    if (!autoWindow(this.settings.pickauto, false)) return;
    this.windowStart = { screen: s, world: w, viaClick: true };
    this.previewAt = 0;
    this.view.overlay.windowRect = { a: s, b: s };
    this.view.requestOverlay();
  }

  /**
   * 그립을 눌렀을 때. Shift면 핫 그립에 더하거나 빼고(명령은 시작하지 않는다), 아니면 그립 편집(GRIPEDIT):
   * 누른 그립이 핫 그립 가운데 하나면 모든 핫 그립을, 아니면 그 그립 하나를(같은 점에 겹친 그립은 함께) 넘긴다
   */
  private clickGrip(point: Pt, shift: boolean): void {
    this.clearGripHover();
    closeMenu();
    const i = this.hotGrips.findIndex((p) => samePt(p, point));
    if (shift) {
      if (i >= 0) this.hotGrips.splice(i, 1);
      else this.hotGrips.push(point);
      this.view.overlay.hotGrips = [...this.hotGrips];
      this.view.requestOverlay();
      return;
    }
    const points = i >= 0 ? [...this.hotGrips] : [point];
    const items = this.gripList.filter((g) => points.some((p) => samePt(p, g.point))).map((g) => ({ handle: g.handle, id: g.id, point: g.point }));
    this.hotGrips = [];
    this.hotGrip = { point, items };
    this.view.overlay.hotGrips = points.filter((p) => !samePt(p, point));
    this.view.overlay.hotGrip = point;
    void this.run('GRIPEDIT');
  }

  /** 객체 선택 프롬프트에서 고른 것(단계로 남기고, 단일이면 끝) */
  private pickedInSelect(r: SelectRequest, hs: string[], mode: PickMode): void {
    this.selectStep(r.history, hs, mode);
    if (r.single && this.request === r) r.resolve({ handles: [...(this.active?.selection ?? [])] });
  }

  /** 왼쪽 버튼을 눌렀을 때(명령이 없거나 객체 선택 중): 그립·끌어 옮기기·창 가운데 무엇인지 정해 둔다 */
  private onDown(w: Pt, s: Pt, ev: PointerEvent): void {
    this.press = null;
    // 마지막 누르기의 종류(269차): 끌기로 끝난 누르기에는 onClick이 오지 않으므로 화면 누르기(마우스·펜 왼쪽 버튼)에서도 적는다 —
    // 손가락 톡 뒤 마우스 누르기가 끌기로 끝나고 오는 dblclick이 앞 손가락 톡의 고르기 거리를 쓰지 않게
    this.lastClickTouch = ev.pointerType === 'touch';
    const st = this.active;
    const r = this.request;
    if (!st || ev.pointerType === 'touch' || (r && r.kind !== 'select') || this.windowStart?.viaClick) return;
    let kind: 'grip' | 'move' | 'window' | 'sub' = 'window';
    const tol = this.view.overlay.pickbox * this.view.pixelSize();
    let hit: string | null | undefined;
    if (!r && !this.running && st.selection.size) {
      const onGrip = !!this.gripAt(w);
      hit = onGrip ? null : (this.picker()?.pick(w.x, w.y, tol) ?? null);
      kind = pressKind({ onGrip, hit, selected: st.selection, busy: false });
    } else if (!r && !ev.shiftKey && this.subGripAt(w)) kind = 'grip';
    // 끌어서 여러 셀 고르기(30차 — 도움말 "About Modifying Tables": 여러 셀은 누르고 끌어 고른다): 셀 안(누르면 셀을 고를 자리)에서
    // 누른 채 끌면 창·올가미 선택 대신 지나간 범위의 셀. 끌지 않고 떼면 예전처럼 누르기(onClick)
    let sub: SubSelection | undefined;
    if (kind === 'window' && !r && !this.running && !this.viewOnly && this.subSelections.some((f) => f.dragStart)) {
      const picked = hit !== undefined ? hit : (this.picker()?.pick(w.x, w.y, tol) ?? null);
      const opt = { shift: ev.shiftKey, touch: false, tol };
      sub = this.subSelections.find((f) => f.dragStart?.(w, picked, opt));
      if (sub) kind = 'sub';
    }
    this.press = { kind, world: w, screen: s, ...(sub ? { sub } : {}) };
    this.previewAt = 0;
  }

  private onDrag(a: Pt, b: Pt, done: boolean, ev: PointerEvent): void {
    const st = this.active;
    // 그립을 눌러 끌기: 그립 편집을 시작하고, 놓은 곳을 그 점으로(클릭-클릭과 같은 결과)
    if (this.press?.kind === 'grip') {
      const pr = this.press;
      if (!pr.started) {
        pr.started = true;
        const g = this.gripAt(pr.world);
        if (g) this.clickGrip(g.point, false);
        else {
          // 고른 표 셀의 그립(29차)
          const sg = this.subGripAt(pr.world);
          sg?.s.gripPress?.(sg.i, pr.world);
        }
      }
      if (done) {
        this.press = null;
        if (this.request?.kind === 'point') this.onClick(this.view.screenToWorld(b.x, b.y), b, ev);
      }
      return;
    }
    // 부분 고르기 끌기(30차 표 셀 범위): 지나간 자리까지 넓힌다(Esc로 그만뒀으면 떼기까지 무시)
    if (this.press?.kind === 'sub') {
      const pr = this.press;
      if (!pr.started) {
        pr.started = true;
        this.clearHover();
      }
      if (!this.request && !this.running) pr.sub?.dragTo?.(this.view.screenToWorld(b.x, b.y), done);
      if (done) this.press = null;
      return;
    }
    if (!st || (this.request && this.request.kind !== 'select')) return;
    const pr = this.press ?? (this.press = { kind: 'window', world: this.view.screenToWorld(a.x, a.y), screen: { x: a.x, y: a.y } });
    this.clearGripHover();
    if (pr.kind === 'move') {
      this.dragMove(pr, b, done, ev);
      return;
    }
    const remove = this.request?.kind === 'select' ? this.request.remove : false;
    // 빈 곳을 누른 채 끌어 고르기는 PICKAUTO(객체 선택 프롬프트 1, 명령 프롬프트 4)가 켜져 있을 때만
    if (!this.windowStart && !autoWindow(this.settings.pickauto, this.request?.kind === 'select')) {
      if (done) this.press = null;
      return;
    }
    // 누른 채 끌기: 올가미(AutoCAD 기본), 끄면 직사각형 창
    if (this.lassoOn && !this.windowStart) {
      const lasso = pr.lasso ?? (pr.lasso = new Lasso(pr.screen));
      lasso.add(b);
      const o = this.view.overlay;
      o.lasso = { pts: lasso.pts, mode: lasso.mode };
      o.windowRect = null;
      this.cmd.setPrompt(`${lasso.label} 옵션을 순환하려면 스페이스바를 누르십시오.`);
      if (!done) {
        this.updateSelectPreview();
        this.view.requestOverlay();
        return;
      }
      this.press = null;
      o.lasso = null;
      o.preview = [];
      this.restorePrompt();
      if (!lasso.usable) {
        this.finishWindow(a, b, ev, remove);
        return;
      }
      const pk = this.picker();
      if (pk) this.applyPicked(this.expandPick(lasso.select(pk, (p) => this.view.screenToWorld(p.x, p.y))), pickMode(this.settings.pickadd, { shift: ev.shiftKey, removing: remove }));
      this.view.requestOverlay();
      return;
    }
    this.view.overlay.windowRect = { a, b };
    this.updateSelectPreview();
    this.view.requestOverlay();
    if (done) {
      this.press = null;
      this.finishWindow(a, b, ev, remove);
    }
  }

  /** 올가미·창 선택이 끝난 뒤 명령행 프롬프트를 되돌린다 */
  private restorePrompt(): void {
    const r = this.request;
    this.cmd.setPrompt(!r ? '' : r.kind === 'select' ? (r.remove ? '객체 제거:' : r.prompt) : this.promptOf(r));
  }

  /** 선택한 객체를 끌어 옮기기(놓을 때 Ctrl·⌘이면 복사) */
  private dragMove(pr: NonNullable<App['press']>, b: Pt, done: boolean, ev: PointerEvent): void {
    const st = this.active!;
    const wb = this.view.screenToWorld(b.x, b.y);
    const d = { x: wb.x - pr.world.x, y: wb.y - pr.world.y };
    const copy = ev.ctrlKey || ev.metaKey;
    const o = this.view.overlay;
    if (!pr.ghost) {
      const pk = this.picker();
      pr.ghost = new DragGhost(pk ? [...st.selection].slice(0, 3000).map((h) => pk.geometry(h)) : []);
      this.clearHover();
    }
    if (!done) {
      o.ghost = pr.ghost.at(d.x, d.y);
      o.rubber = [{ pts: [pr.world.x, pr.world.y, wb.x, wb.y], dashed: true }];
      o.tip = copy ? '복사' : '이동';
      this.view.requestOverlay();
      return;
    }
    this.press = null;
    o.ghost = [];
    o.rubber = [];
    o.tip = null;
    this.view.requestOverlay();
    void commitDrag(this, [...st.selection], d, copy);
  }

  /**
   * 오른쪽 버튼을 눌렀다(마우스·펜): 명령이 없고 고른 객체 위(그립이 아닌 곳 — 왼쪽 끌기와 같은 판정)면 끌어 놓기를 지켜본다.
   * 보기 모드·명령 중·선택 없음·손가락은 아니다(손가락의 길게 누르기는 정밀 조준)
   */
  private onRightDown(w: Pt, _s: Pt, ev: PointerEvent): boolean {
    void _s;
    if (this.rightPress?.menu) closeMenu();
    this.rightPress = null;
    const st = this.active;
    if (!st || this.viewOnly || this.request || this.running || !st.selection.size || ev.pointerType === 'touch' || this.windowStart) return false;
    const onGrip = !!this.gripAt(w);
    const hit = onGrip ? null : (this.picker()?.pick(w.x, w.y, this.view.overlay.pickbox * this.view.pixelSize()) ?? null);
    if (pressKind({ onGrip, hit, selected: st.selection, busy: false }) !== 'move') return false;
    this.rightPress = { world: w };
    return true;
  }

  /**
   * 오른쪽 버튼으로 고른 객체를 끈다: 미리보기가 따라오고, 놓으면 그 자리에 메뉴(여기로 이동·여기로 복사·블록으로 붙여넣기·취소 —
   * AutoCAD 도움말 "About Copying Objects"). 기준점은 누른 자리. 메뉴가 닫히면(고르든 Esc·바깥을 누르든) 미리보기를 치운다
   */
  private onRightDrag(a: Pt, b: Pt, phase: 'move' | 'drop' | 'cancel', ev: PointerEvent): void {
    void a;
    const st = this.active;
    const pr = this.rightPress;
    if (!st || !pr || pr.menu) return;
    if (phase === 'cancel') {
      this.endRightDrag();
      return;
    }
    const wb = this.view.screenToWorld(b.x, b.y);
    const d = { x: wb.x - pr.world.x, y: wb.y - pr.world.y };
    const o = this.view.overlay;
    if (!pr.ghost) {
      const pk = this.picker();
      pr.ghost = new DragGhost(pk ? [...st.selection].slice(0, 3000).map((h) => pk.geometry(h)) : []);
      this.clearHover();
    }
    o.ghost = pr.ghost.at(d.x, d.y);
    o.rubber = [{ pts: [pr.world.x, pr.world.y, wb.x, wb.y], dashed: true }];
    o.tip = null;
    this.view.requestOverlay();
    if (phase === 'move') return;
    pr.menu = true;
    const handles = [...st.selection];
    const base = { ...pr.world };
    const act = (k: DropAction) => {
      if (this.active !== st) return;
      if (k === 'block') void pasteDragAsBlock(this, handles, base, wb);
      else void commitDrag(this, handles, d, k === 'copy');
    };
    showMenu(ev.clientX, ev.clientY, dropMenuItems(act), { onClose: () => this.rightPress === pr && this.endRightDrag() });
  }

  /** 오른쪽 버튼 끌어 놓기를 끝낸다(미리보기를 치운다) */
  private endRightDrag(): void {
    if (!this.rightPress) return;
    this.rightPress = null;
    const o = this.view.overlay;
    o.ghost = [];
    o.rubber = [];
    this.view.requestOverlay();
  }

  /** 창·올가미로 고른 것을 선택에 더하거나 빼거나 바꾼다(객체 선택 중이면 단계로 남기고 단일이면 끝) */
  private applyPicked(hits: string[], mode: PickMode): void {
    const r = this.request;
    if (r?.kind === 'select') this.pickedInSelect(r, hits, mode);
    else this.setSelection(hits, mode);
  }

  private finishWindow(a: Pt, b: Pt, ev: PointerEvent, remove = false): void {
    this.windowStart = null;
    this.view.overlay.windowRect = null;
    this.view.overlay.preview = [];
    const pk = this.picker();
    if (!pk) return;
    const wa = this.view.screenToWorld(a.x, a.y);
    const wb = this.view.screenToWorld(b.x, b.y);
    const crossing = b.x < a.x;
    const rect: [number, number, number, number] = [Math.min(wa.x, wb.x), Math.min(wa.y, wb.y), Math.max(wa.x, wb.x), Math.max(wa.y, wb.y)];
    const hits = this.expandPick(pk.select(rect, crossing));
    // PICKADD: 1·2 더하기(Shift 빼기), 0 바꾸기(Shift 더하기)
    this.applyPicked(hits, pickMode(this.settings.pickadd, { shift: ev.shiftKey, removing: remove }));
    this.view.requestOverlay();
  }

  /** 창·올가미를 끄는 동안 걸릴 객체를 강조(선택 미리보기 — SELECTIONPREVIEW가 켜져 있을 때). 0.1초에 한 번, 300개까지 */
  private updateSelectPreview(): void {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now < this.previewAt) return;
    this.previewAt = now + 100;
    const pk = this.picker();
    const o = this.view.overlay;
    if (!pk) return;
    if (!previewOn(this.settings.selectionPreview, !!this.request || !!this.running)) {
      o.preview = [];
      return;
    }
    let hits: string[] = [];
    if (o.lasso && this.press?.lasso?.usable) hits = this.press.lasso.select(pk, (p) => this.view.screenToWorld(p.x, p.y));
    else if (o.windowRect) {
      const { a, b } = o.windowRect;
      const wa = this.view.screenToWorld(a.x, a.y);
      const wb = this.view.screenToWorld(b.x, b.y);
      if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > 2) hits = pk.select([Math.min(wa.x, wb.x), Math.min(wa.y, wb.y), Math.max(wa.x, wb.x), Math.max(wa.y, wb.y)], b.x < a.x);
    }
    const sel = this.active?.selection;
    o.preview = hits
      .filter((h) => !sel?.has(h))
      .slice(0, 300)
      .map((h) => pk.geometry(h));
  }

  /** 선택 순환(SELECTIONCYCLING 2): 겹친 객체가 여럿이면 목록에서 고르게 한다. 목록을 띄웠으면 true */
  selectionCycling = 0;
  private cycleMenu(pk: Picker, w: Pt, tol: number, ev: PointerEvent, pick: (h: string) => void): boolean {
    if (this.selectionCycling !== 2) return false;
    const all = pk.pickAll(w.x, w.y, tol);
    if (all.length < 2) return false;
    const st = this.active!;
    const items = all.slice(0, 20).map((h) => {
      const e = st.doc.entityIndex.get(h);
      return {
        // 도면층 이름은 도면 글(104차 — " · " 조각마다 옮기면 이름이 바뀌었다)
        label: e ? `${entityKindName(e.type)} · ${ft(e.layer)}` : h,
        run: () => pick(h),
        hover: () => {
          this.view.overlay.hover = pk.geometry(h);
          this.view.requestOverlay();
        },
      };
    });
    showMenu(ev.clientX + 8, ev.clientY + 8, [{ heading: `선택 순환 — ${all.length}개 겹침` }, ...items]);
    return true;
  }

  private expandPick(hs: string[]): string[] {
    return this.selectionExpander ? this.selectionExpander(hs) : hs;
  }

  /** 한계 검사(LIMCHECK·PLIMCHECK)가 켜져 있고 점이 한계 밖이면 알리고 true */
  private outsideLimits(p: Pt): boolean {
    const st = this.active;
    if (!st || st.blockEdit) return false;
    const cmd = this.running?.name;
    if (cmd === 'ZOOM' || cmd === 'PAN' || cmd === 'LIMITS') return false;
    const model = st.space === MODEL_SPACE;
    const h = st.doc.header;
    if (Number(h.get(model ? '$LIMCHECK' : '$PLIMCHECK') ?? 0) !== 1) return false;
    const v2 = (k: string) => {
      const v = h.get(k);
      return v && typeof v === 'object' ? { x: v.x, y: v.y } : null;
    };
    const layout = model ? null : st.layoutFor(st.space);
    const lo = model ? v2('$LIMMIN') : (layout?.limitsMin ?? v2('$PLIMMIN'));
    const hi = model ? v2('$LIMMAX') : (layout?.limitsMax ?? v2('$PLIMMAX'));
    // 쓸 수 없는 한계(뒤집힘·NaN·크기 0 — LIMITS 명령이 받지 않는 값)는 없는 한계로(379차 — 전에는 모든 점이 한계 밖이라 그릴 수 없었다)
    if (!lo || !hi || !(hi.x > lo.x && hi.y > lo.y)) return false;
    const e = 1e-9 * Math.max(1, Math.abs(hi.x - lo.x), Math.abs(hi.y - lo.y));
    if (p.x >= lo.x - e && p.x <= hi.x + e && p.y >= lo.y - e && p.y <= hi.y + e) return false;
    this.cmd.print('**한계 밖', 'err');
    return true;
  }

  private onDblClick(w: Pt, sp: Pt): void {
    const st = this.active;
    if (!st || this.request) return;
    // 화면의 번호를 두 번 누른 것은 한 번 누른 것과 같다(789차): 그 아래의 객체를 고치지 않는다
    if (this.idle && this.view.overlay.hit?.(sp, this.lastClickTouch, true)) return;
    // 객체를 고르는 거리는 바로 앞 누르기와 같다(268차 — 손가락 두 번 톡은 톡 고르기의 PICKBOX × 3: 톡 한 번으로 고르는 객체를 두 번 톡 하면 그 편집.
    // 전에는 × 1이라 5~15px 떨어진 두 번 톡이 편집을 열지 않고 표 빈 셀 찾기로 빠졌다). 보기 모드는 아래에서 객체를 고르지 않는다(269차)
    const tol = this.pickTolerance(this.lastClickTouch);
    // 배치: 뷰포트 안을 두 번 누르면 모형 공간으로, MSPACE에서 뷰포트 밖이면 종이 공간으로
    if (st.onLayout && !st.blockEdit) {
      const at = this.viewportAt(st, this.view.paperPoint(sp.x, sp.y));
      if (st.msVp && !at) {
        this.exitViewport(st);
        return;
      }
      if (!st.msVp && at) {
        // 그 자리 배치 객체(표제란 글·도면 공간 치수 등)가 있으면 그 객체 편집으로 넘긴다. 보기 모드는 그 편집이 없어 객체를 보지 않고 들어간다
        // (269차 — README 「뷰포트 안을 두 번 눌러(MSPACE)」, 보기 모드는 두 번 눌러 고치기만 없다. 전에는 PICKBOX 안에 배치 객체가 있으면
        // 들어가지도 고치지도 않았다)
        const hit = this.viewOnly ? null : this.picker()?.pick(w.x, w.y, tol);
        if (!hit || hit === at.handle) {
          this.enterViewport(st, at);
          return;
        }
      }
    }
    // 보기 모드: 뷰포트 들어가고 나가기만, 객체 편집은 열지 않는다
    if (this.viewOnly) return;
    const pk = this.picker();
    const h = pk?.pick(w.x, w.y, tol);
    if (!h) {
      // 27차: 표의 빈 셀 안은 격자선·문자에서 멀어 잡히지 않는다 — 그 자리를 셀로 품은 표가 있으면 그 셀 제자리 편집(없으면 예전처럼 아무것도 않는다).
      // 나눠 받은 조각을 받지 못하면(오프라인 첫 쓰기) 명령 밖 실패 줄로(374차 — 전에는 잡히지 않은 거부)
      void import('./tablecmds').then((m) => m.editTableCellAt(this, w)).catch((e) => this.reportFailure(e));
      return;
    }
    const e = st.doc.entityIndex.get(h);
    if (e && this.dblClickHandlers.some((f) => f.dblclick(h, e, w))) return;
    // 표는 셀 편집, 여러 줄은 여러 줄 편집 도구
    const tableLike = (x: Entity | undefined): boolean => isEditableTable(x);
    if (tableLike(e)) {
      this.setSelection([h], 'replace');
      void import('./tablecmds').then((m) => m.editTableAt(this, h, w)).catch((e) => this.reportFailure(e));
      return;
    }
    // 외부 참조를 두 번 누르면 참조 편집(AutoCAD와 같다)
    if (e?.type === 'INSERT' && ((this.active?.doc.blocks.get(tableKey(e.block))?.flags ?? 0) & 4) !== 0) {
      this.setSelection([h], 'replace');
      void this.run('REFEDIT', `${h}@${w.x},${w.y}`);
      return;
    }
    if (e?.type === 'ARCALIGNEDTEXT') {
      this.setSelection([h], 'replace');
      void this.run('ARCTEXT');
      return;
    }
    if (e?.type === 'MLINE') {
      this.setSelection([h], 'replace');
      void this.run('MLEDIT');
      return;
    }
    if (e?.type === 'HATCH') {
      this.setSelection([h], 'replace');
      void this.run('HATCHEDIT');
      return;
    }
    // 문자·치수·속성 블록은 두 번 누르면 바로 고친다(AutoCAD와 같다)
    if (e && (e.type === 'TEXT' || e.type === 'MTEXT' || e.type === 'ATTDEF' || e.type === 'DIMENSION' || (e.type === 'INSERT' && e.attribs.some((a) => !(a.attFlags & 2))))) {
      this.setSelection([h], 'replace');
      void import('./editcmds').then((m) => m.editText(this, h)).catch((e) => this.reportFailure(e));
      return;
    }
    // 그 밖의 기본 편집(AutoCAD 2026 두 번 누르기 동작): 폴리선 PEDIT, 스플라인 SPLINEDIT, 블록 참조 BEDIT, 형상 객체 빠른 특성
    const cmd = e ? dblClickCommand(e) : null;
    this.setSelection([h], 'replace');
    if (cmd && this.findCommand(cmd)) {
      void this.run(cmd);
      return;
    }
    this.ui.openPalette('props');
  }

  /**
   * 오른쪽 클릭(SHORTCUTMENU, AutoCAD 2026 기본 11): 명령 중 옵션이 없는 프롬프트·객체 선택은 바로 Enter, 옵션이 있으면 명령 모드 메뉴,
   * Shift·Ctrl+오른쪽 클릭(점 프롬프트)은 객체 스냅 재지정 메뉴. 명령이 없으면 그립 위는 다기능 그립 메뉴, 고른 표 셀이 있으면 셀 메뉴(29차), 그 밖은 편집·기본 모드 메뉴.
   * 모드 메뉴를 끄면 Enter(명령이 없으면 직전 명령 반복), 시간에 민감한 오른쪽 클릭(16)은 held(누른 시간)가 짧으면 Enter·길면 메뉴
   */
  private onContext(w: Pt, _s: Pt, ev: MouseEvent, held?: number): void {
    void _s;
    closeMenu();
    // 끌지 않은 오른쪽 클릭이다(끌어 놓기를 지켜보던 것은 끝)
    this.endRightDrag();
    // 보기 모드: 편집 명령 메뉴를 띄우지 않는다(안드로이드 길게 누르기의 contextmenu도 여기로 온다)
    if (this.viewOnly) return;
    if (this.windowStart) {
      this.windowStart = null;
      this.view.overlay.windowRect = null;
      this.view.overlay.preview = [];
    }
    const st = this.active;
    const r = this.request;
    const providers = (mode: ContextMenuMode): ContextMenuItem[] => {
      const out: ContextMenuItem[] = [];
      const sel = st ? [...st.selection] : [];
      for (const pv of this.contextMenuProviders) {
        const its = pv.items({ mode, selection: sel, point: w, st });
        if (its?.length) out.push({ separator: true }, ...its);
      }
      return out;
    };
    if (r?.kind === 'point' && (ev.shiftKey || ev.ctrlKey || ev.metaKey)) {
      showContextMenu(ev.clientX, ev.clientY, [{ heading: '객체 스냅 재지정' }, ...osnapItems(this)]);
      return;
    }
    const sm = this.settings.shortcutMenu;
    const dur = this.settings.shortcutMenuDuration;
    if (r) {
      if (contextAction(sm, 'command', r.kind !== 'select' && r.keywords.length > 0, held, dur) === 'enter') {
        this.onInput('', true);
        return;
      }
      showContextMenu(ev.clientX, ev.clientY, commandMenu(this, r, providers('command')));
      return;
    }
    if (st && !this.running && st.selection.size) {
      const g = this.gripAt(w);
      const items = g ? this.gripMenuItems(g.point) : [];
      if (items.length) {
        this.clearGripHover();
        showContextMenu(ev.clientX, ev.clientY, items);
        return;
      }
    }
    const sel = st ? [...st.selection] : [];
    // 고른 부분(표 셀 — 29차)의 바로 가기 메뉴: 고른 것이 있는 편집 모드 메뉴로 친다
    const sub = st && !this.running && !sel.length ? this.subSelections.find((s) => s.active() && s.menu) : undefined;
    const subItems = sub?.menu?.(w) ?? null;
    if (subItems?.length) {
      if (contextAction(sm, 'edit', true, held, dur) === 'enter') {
        if (this.lastCommand && !this.running) void this.run(this.lastCommand);
        return;
      }
      showContextMenu(ev.clientX, ev.clientY, subItems);
      return;
    }
    // 기본·편집 모드 메뉴를 껐으면(또는 짧게 눌렀으면) 직전 명령 반복
    if (contextAction(sm, sel.length ? 'edit' : 'default', true, held, dur) === 'enter') {
      if (this.lastCommand && !this.running) void this.run(this.lastCommand);
      return;
    }
    const extra: ContextMenuItem[] = [];
    if (st && sel.length === 1 && isDynamicReference(st.doc, st.doc.entityIndex.get(sel[0]!))) {
      extra.push({ label: '동적 블록 특성', run: () => void this.run('DYNPROPS') }, { label: '블록 재설정', run: () => void this.run('RESETBLOCK') });
    }
    extra.push(...providers(sel.length ? 'edit' : 'default'));
    showContextMenu(ev.clientX, ev.clientY, idleMenu(this, w, extra).items);
  }

  // -------------------------------------------------------------------------
  // 키보드
  // -------------------------------------------------------------------------

  /**
   * 명령행 입력란이 키를 처리하기 전에 본다: 올가미 중 스페이스바(종류 순환), 동적 입력의 Tab(칸 잠그고 옮기기).
   * 처리했으면 true(명령행은 기본 동작을 막고 넘어간다)
   */
  private interceptKey(ev: KeyboardEvent): boolean {
    // 메뉴·상자가 받은 키의 되풀이(384차)는 명령행도 받지 않는다(처리한 것으로 — 명령행은 기본 동작을 막고 넘어간다)
    if (this.heldElsewhere(ev)) return true;
    if (this.subKey(ev)) return true;
    // 올가미 꼴 순환은 처음 누름만(384차 — 누르고 있으면 되풀이마다 돌아 뗀 때 꼴이 우연이었다). 되풀이는 처리한 것으로(Enter로 가지 않게)
    if (ev.key === ' ' && this.press?.lasso) return ev.repeat || this.cycleLasso();
    if (ev.key === 'Tab' && !ev.shiftKey && !ev.ctrlKey && !ev.metaKey && !this.cmd.suggesting) return this.snapTab() || this.dynTab();
    return false;
  }

  /** 앱 키 처리(onKey·명령행 intercept)에 닿은 마지막 새 누름의 키. 창 앞 단계가 새 누름마다 지운다(384차) */
  private heldKey: string | null = null;
  /** 마지막 새 누름을 받은 층(402차 — keyLayer, null은 앱 키 길). undefined: 창을 떠난 뒤 새 누름 없음 */
  private heldLayer: Element | null | undefined = undefined;

  /**
   * 누르고 있는 키의 되풀이(repeat)를 앱이 받지 않을지(384차): 새 누름이면 그 키를 적고 거짓, 되풀이는 처음 누름이 앱 키 처리에 닿은 키일 때만 받는다.
   * 처음 누름을 메뉴·대화 상자가 받아(그 Esc·Enter로 닫음) 초점이 뒤로 오면 되풀이가 새어 고른 것을 풀거나 돌던 명령을 취소하거나 그 물음에 Enter를 넣었다
   * (ui/dom.ts 대화 상자 — 「명령 중에 연 상자를 Esc로 닫아도 진행 중인 명령은 그대로」)
   */
  private heldElsewhere(ev: KeyboardEvent): boolean {
    if (!ev.repeat) {
      this.heldKey = ev.key;
      return false;
    }
    return this.heldKey !== ev.key;
  }

  /** Ctrl(⌘) 한 번 누르기(다기능 그립의 Ctrl 순환) */
  private readonly ctrlTap = new CtrlTap();

  /** 키 누름·뗌을 Ctrl 한 번 누르기로 본다: 지금 점 요청이 받겠다고 했으면(ctrlTap) 그 키워드로 끝낸다 */
  private ctrlTapKey(ev: KeyboardEvent, down: boolean): void {
    const t = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (down) {
      this.ctrlTap.keyDown(ev, t);
      return;
    }
    if (!this.ctrlTap.keyUp(ev, t)) return;
    const r = this.request;
    if (r?.kind !== 'point' || !r.ctrlTap) return;
    this.finishPoint(r, { keyword: r.ctrlTap });
  }

  /** 마지막으로 찾은 객체 스냅 후보(알맞은 차례) */
  private lastSnaps: SnapPoint[] = [];
  /** 스냅 표식 위 Tab 순환: Tab을 처음 누른 자리(at)의 후보 목록과 지금 차례 */
  private snapCycle: { req: PointRequest; at: Pt; list: SnapPoint[]; i: number } | null = null;

  /**
   * 스냅 표식 위의 Tab: 조준창 안에 겹친 스냅 후보가 둘 넘으면 다음 후보로 돈다(AutoCAD와 같다 — 커서를 조준창 밖으로 옮기면 처음부터).
   * 동적 입력 칸에 친 값이 있으면 그 칸 잠그기(dynTab)가 먼저다
   */
  private snapTab(): boolean {
    const r = this.request;
    const m = this.lastMove;
    if (r?.kind !== 'point' || !m || this.cmd.input.value.trim()) return false;
    if (this.snapCycle?.req === r) this.snapCycle.i++;
    else if (this.lastSnaps.length > 1) this.snapCycle = { req: r, at: m.w, list: this.lastSnaps, i: 1 };
    else return false;
    this.onMove(m.w, m.s, m.ev, true);
    return true;
  }

  /** 올가미를 끄는 중 스페이스바: 걸침 → 윈도우 → 울타리 */
  private cycleLasso(): boolean {
    const l = this.press?.lasso;
    if (!l) return false;
    l.cycle();
    this.view.overlay.lasso = { pts: l.pts, mode: l.mode };
    this.cmd.setPrompt(`${l.label} 옵션을 순환하려면 스페이스바를 누르십시오.`);
    this.previewAt = 0;
    this.updateSelectPreview();
    this.view.requestOverlay();
    return true;
  }

  /** 동적 입력의 Tab: 지금 칸에 친 값을 잠그고 다음 칸으로(점 요청에서만, 그 밖에는 Tab을 넘긴다) */
  private dynTab(): boolean {
    const r = this.request;
    const st = this.active;
    if (!st || !this.dynOn || r?.kind !== 'point' || r.allowText) return false;
    if (this.dyn.tab(this.cmd.input.value, !!r.base, st.units.aunits)) this.cmd.clearInput();
    const m = this.lastMove;
    if (m) this.onMove(m.w, m.s, m.ev, true);
    else {
      this.updateDynFields();
      this.view.requestOverlay();
    }
    return true;
  }

  /**
   * Ctrl+Z(redo 거짓)·Ctrl+Y·Ctrl+Shift+Z(참)가 명령 취소·다시 실행을 돌릴지. 편집 화면은 늘 참. 휴대폰 보기 모드는 그 맨 위가 보기 모드에서 쌓인 단계
   * (보기 모드로 들어갈 때의 맨 위 — viewFloor — 와 다른 항목)일 때만(251차 — 편집 화면에서 한 편집·되돌린 편집을 보기 모드에서 되돌리고 다시 하던 것).
   * 항목은 되돌리고 다시 할 때 같은 객체가 두 목록을 오간다(edit/session.ts)
   */
  private viewStep(redo: boolean): boolean {
    const s = this.active?.session;
    if (!this.viewOnly || !s) return true;
    const top = redo ? s.redoTop() : s.undoTop();
    const floor = this.viewFloor.get(s);
    return !!top && top !== (redo ? floor?.redo : floor?.undo);
  }

  /**
   * Ctrl+Z·명령 취소 단추(745차): 도는 명령이 「명령 취소(U)」를 묻고 있으면 그 옵션(LINE·PLINE이면 마지막 선분 하나), 아니면 도면 되돌리기.
   * 도면 되돌리기(U)는 도는 명령을 끊어 그 명령이 그린 것이 통째로 사라졌다. AutoCAD 웹 도움말 LINE: 앞 선분은 Ctrl(⌘)+Z로 되돌린다
   */
  undoStep(): void {
    if (this.request?.keywords.some((k) => k.key === 'U' && k.label === '명령 취소')) this.submitInput('U');
    else void this.run('U');
  }

  /**
   * Enter(Ctrl+J·Ctrl+M·도면 위 Enter): 명령 중이면 입력, 아니면 직전 명령 반복(보기 모드는 보기 모드가 여는 명령만 — repeatName).
   * held(누르고 있는 키의 되풀이 — 384차): 물음에는 그대로 넣고(AutoCAD 데스크톱 키 반복 꼴), 직전 명령 반복은 처음 누름만 —
   * 전에는 되풀이마다 직전 명령을 다시 돌려(물음이 있는 명령은 「시작 → 다음 되풀이 Enter로 끝 → 다시 시작」) 수십 번 돌았다
   */
  private pressEnter(inCmd: boolean, held = false): void {
    const again = this.repeatName;
    if (inCmd) this.cmd.submitCurrent(held);
    else if (this.request) this.onInput('', true);
    else if (again && !held) void this.run(again);
  }

  /** Ctrl 단축키(keys.ts)의 동작. held: 누르고 있는 키의 되풀이(Ctrl+J·M — pressEnter) */
  private ctrlKey(a: NonNullable<ReturnType<typeof ctrlAction>>, inCmd: boolean, held = false): void {
    if ('enter' in a) return this.pressEnter(inCmd, held);
    if ('cancel' in a) {
      if (inCmd) this.cmd.escape();
      else this.cancel();
      return;
    }
    if ('run' in a) {
      void this.run(a.run);
      return;
    }
    switch (a.toggle) {
      case 'grid':
        return this.toggleGrid();
      case 'snap':
        return this.toggleSnap();
      case 'ortho':
        return this.toggleOrtho();
      case 'osnap':
        return this.toggleOsnap();
      case 'polar':
        return this.togglePolar();
      case 'coords':
        return this.cycleCoords();
      case 'pickstyle':
        void import('./util2-select')
          .then((m) => {
            const v = m.pickstyle() ^ 1;
            m.setPickstyle(v);
            this.cmd.print(v & 1 ? '<그룹 켜기>' : '<그룹 끄기>');
          })
          .catch((e) => this.reportFailure(e));
        return;
    }
  }

  private onKey(ev: KeyboardEvent): void {
    const t = ev.target as HTMLElement | null;
    const typing = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
    const inCmd = t === this.cmd.input;
    // Ctrl(⌘) 단축키가 그 칸의 글 고치기인지(745차): 글 칸이면 그 칸의 키. 명령행은 친 글이 있을 때만 — 비었으면 도면의 키(명령·좌표를 자판으로 친 뒤,
    // 문자 편집을 Enter로 마친 뒤 초점이 명령행에 남아 Ctrl+Z·Y·A·C·X가 아무 일도 하지 않았다). 붙여넣기는 비어도 명령행의 글 붙여넣기 그대로
    // (AutoCAD PASTECLIP: 커서가 명령행에 있으면 글을 그 프롬프트에 붙인다)
    const pasting = textEntry(t);
    const ownText = pasting && !(inCmd && !this.cmd.input.value);
    const mod = ev.ctrlKey || ev.metaKey;
    if (ev.key === 'Shift') this.setShift(true);
    // 대화상자·메뉴 안의 키는 그 상자가 받는다(글자가 뒤의 명령행으로 가거나, Enter가 단추 대신 명령을 끝내지 않게)
    if (t?.closest?.('.dialog-back, .menu, .language-list')) return;
    // 도움말에 없는 수식 조합의 브라우저 기능(459차 — keys.ts browserKey: Shift+F3 앞 찾기·Shift/Ctrl+F5 캐시 무시 새로 고침·Shift+Esc 작업 관리자·
    // Ctrl+Shift+Delete 사용 기록 삭제)은 되풀이까지 앱 일 없이 넘긴다. 전에는 F3·F5·Esc·Delete 갈래가 수식 키를 보지 않아 객체 스냅·등각평면·취소·지우기로 먹었다
    if (browserKey(ev)) return;
    // 키를 누르고 있으면(브라우저가 keydown을 repeat로 거듭 보낸다 — 384차): 처음 누름을 메뉴·상자가 받은 키의 되풀이(heldElsewhere)와
    // 켜고 끄기·한 번만 할 일(keys.ts onceKey — F2·F7·Ctrl+G·Ctrl+O·Ctrl+S 등)의 되풀이는 처음 누름이 막은 브라우저 기본 동작(저장·인쇄 창 등)만 막고 버린다.
    // 전에는 되풀이마다 뒤집혀 손을 뗀 때 상태가 우연이었고, 열기·저장·플롯 창과 명령을 거듭 불렀다
    if (this.heldElsewhere(ev) || (ev.repeat && onceKey(ev, ownText, inCmd))) {
      ev.preventDefault();
      return;
    }
    // 명령행 입력란의 키는 명령행이 먼저 처리했다(intercept). 여기서는 막힌 키를 다시 보지 않는다
    if (inCmd && ev.defaultPrevented && (ev.key === ' ' || ev.key === 'Tab')) return;
    // Ctrl 제도 보조·입력 키(글을 고치는 다른 입력란에서는 그 입력란의 키).
    // 휴대폰 보기 모드는 보기만(250차): Ctrl+K 하이퍼링크 넣기는 도면을 고쳐 받지 않는다(아무것도 하지 않고 기본 동작도 막지 않음 — 247차 Ctrl+X·V 꼴).
    // 처음 화면(연 도면 없음)의 Ctrl/⌘+0은 브라우저 확대 되돌리기(392차 — 정리할 도면 화면이 없다. 전에는 전체 화면을 불러 키운 화면을 되돌리지 못했다)
    const ca = !ownText || inCmd ? ctrlAction(ev) : null;
    if (ca && !('run' in ca && ((this.viewOnly && ca.run === 'HYPERLINK') || (!this.active && ca.run === 'CLEANSCREENON')))) {
      ev.preventDefault();
      this.ctrlKey(ca, inCmd, ev.repeat);
      return;
    }
    // 기능 키는 어디서나
    switch (ev.key) {
      case 'F1':
        ev.preventDefault();
        void this.run('HELP');
        return;
      case 'F2':
        ev.preventDefault();
        this.cmd.toggleHistory();
        return;
      case 'F3':
        ev.preventDefault();
        this.toggleOsnap();
        return;
      case 'F5':
        // 등각평면 전환(도면이 없으면 브라우저 새로 고침을 막지 않는다). 휴대폰 보기 모드는 등각평면(VPORT SNAPISOPAIR — 파일에 저장되는 제도 설정)을
        // 바꾸지 않는다(251차 — 도면을 고친 것으로 표시했다). 연 도면을 잃지 않게 새로 고침은 편집 화면처럼 막는다
        if (!this.active) break;
        ev.preventDefault();
        if (!this.viewOnly) cycleIsoPlane(this);
        return;
      case 'F7':
        ev.preventDefault();
        this.toggleGrid();
        return;
      case 'F8':
        ev.preventDefault();
        this.toggleOrtho();
        return;
      case 'F9':
        ev.preventDefault();
        this.toggleSnap();
        return;
      case 'F10':
        // Shift+F10은 키보드 문맥 메뉴(409차 — 막고 극좌표 추적을 바꿔, 초점 줄의 메뉴 대신 제도 설정이 말없이 바뀌었다). 브라우저가 초점 칸에 contextmenu를 보낸다
        if (ev.shiftKey) break;
        ev.preventDefault();
        this.togglePolar();
        return;
      case 'F11':
        ev.preventDefault();
        this.toggleOtrack();
        return;
      case 'F12':
        ev.preventDefault();
        this.toggleDyn();
        return;
    }
    if (mod && ev.shiftKey && !ev.altKey) {
      // 적힌 글자가 먼저, 한글·키릴 자판은 같은 자리의 키(377차 — shortcutKey: 한글 Ctrl+Shift+ㅋ도 다시 하기)
      const k = shortcutKey(ev);
      // 보기 모드는 보기 모드에서 되돌린 단계만 다시 한다(251차 — viewStep, 밖이면 아무것도 하지 않고 기본 동작도 막지 않음)
      if (k === 'z' && !ownText && this.viewStep(true)) {
        ev.preventDefault();
        void this.run('REDO');
        return;
      }
      if (k === 's') {
        ev.preventDefault();
        void this.run('SAVEAS');
        return;
      }
      // 도면층 상태 관리자(저장·복원이 도면을 고침)는 보기 모드에서 열지 않는다(250차)
      if (k === 'l' && !ownText && !this.viewOnly) {
        ev.preventDefault();
        void this.run('LAYERSTATE');
        return;
      }
      // Ctrl+Shift+C = 기준점을 사용하여 복사, Ctrl+Shift+V = 블록으로 붙여넣기(AutoCAD와 같다 — 249차 전에는 Shift를 거르는 아래 Ctrl+C·V 갈래 안에 있어 닿지 않았다).
      // 조건은 Ctrl+C·Ctrl+V와 같다: 복사는 고른 객체가 있을 때(보기 모드도), 붙여넣기는 보기 모드가 아닐 때, 글 칸에서는 그 칸의 키
      if (k === 'c' && !ownText && this.active?.selection.size) {
        ev.preventDefault();
        void this.run('COPYBASE');
        return;
      }
      if (k === 'v' && !pasting && !this.viewOnly) {
        ev.preventDefault();
        void this.run('PASTEBLOCK');
        return;
      }
    }
    if (mod && !ev.shiftKey && !ev.altKey) {
      // 적힌 글자가 먼저, 한글·키릴·かな 자판은 같은 자리의 키, 숫자 줄은 물리 키(377차 — shortcutKey: 한글 Ctrl+ㅋ 되돌리기·AZERTY Ctrl+& 특성)
      const k = shortcutKey(ev);
      // 등각평면 전환. 보기 모드는 바꾸지 않는다(251차 — F5와 같음, 아무것도 하지 않고 기본 동작도 막지 않음 — 250차 Ctrl+K 꼴)
      if (k === 'e' && !ownText && this.active && !this.viewOnly) {
        ev.preventDefault();
        cycleIsoPlane(this);
        return;
      }
      // 최대화한 뷰포트에서 다음 뷰포트로(최대화 중이 아니면 브라우저 새로 고침 그대로)
      if (k === 'r' && !ownText && maximized(this.active)) {
        ev.preventDefault();
        void this.run('VPMAXNEXT');
        return;
      }
      if (k === 'o') {
        ev.preventDefault();
        void this.run('OPEN');
        return;
      }
      if (k === '1') {
        ev.preventDefault();
        void this.run('PROPERTIES');
        return;
      }
      // 보기 모드는 보기 모드에서 한 단계(도면층 시트의 켜고 끄기 등)만 되돌리고 다시 한다(251차 — 편집 화면에서 한 편집은 건드리지 않음)
      if (k === 'z' && !ownText && this.viewStep(false)) {
        ev.preventDefault();
        this.undoStep();
        return;
      }
      if (k === 'y' && !ownText && this.viewStep(true)) {
        ev.preventDefault();
        void this.run('REDO');
        return;
      }
      if (k === 'n') {
        ev.preventDefault();
        void this.run('NEW');
        return;
      }
      // 고른 표 셀의 복사·붙여넣기(750차). 명령행에 초점이 있으면 명령행이 먼저 넘긴다(interceptKey)
      if ((k === 'c' || k === 'v') && !typing && this.subKey(ev)) {
        ev.preventDefault();
        return;
      }
      // 휴대폰 보기 모드는 보기만(247차): 키보드가 붙은 태블릿에서도 잘라내지 않는다(복사는 그대로)
      if ((k === 'c' || (k === 'x' && !this.viewOnly)) && !ownText && this.active?.selection.size) {
        ev.preventDefault();
        void this.run(k === 'c' ? 'COPYCLIP' : 'CUTCLIP');
        return;
      }
      // 보기 모드는 붙여넣지 않는다(247차 — 삽입점을 측정 띠로 물어 객체가 들어갔다)
      if (k === 'v' && !pasting && !this.viewOnly) {
        ev.preventDefault();
        void this.run('PASTECLIP');
        return;
      }
      if (k === 's') {
        ev.preventDefault();
        void this.run('QSAVE');
        return;
      }
      if (k === '9') {
        ev.preventDefault();
        this.cmd.el.hidden = !this.cmd.el.hidden;
        return;
      }
      if (k === '2' && !ownText && !this.viewOnly) {
        // 디자인센터 열기·닫기(AutoCAD와 같다). 다른 도면의 블록·스타일을 넣는 창이라 보기 모드에서는 열지 않는다(250차)
        ev.preventDefault();
        void this.run('ADCENTER');
        return;
      }
      if (k === 'p') {
        ev.preventDefault();
        void this.run('PLOT');
        return;
      }
      if (k === 'a' && !ownText) {
        ev.preventDefault();
        void this.run('SELECTALL');
        return;
      }
      if (k === 'tab' || ev.key === 'Tab') {
        ev.preventDefault();
        this.cycleDoc(1);
        return;
      }
      if (ev.key === 'PageDown' || ev.key === 'PageUp') {
        ev.preventDefault();
        this.cycleLayout(ev.key === 'PageDown' ? 1 : -1);
        return;
      }
    }
    if (typing && !inCmd) return;
    if (inCmd) return; // 명령행이 직접 처리
    // 키보드로 초점을 옮긴 단추·링크·탭은 Enter·Space·Tab을 그 컨트롤이 받는다(마우스로 누른 뒤에는 AutoCAD처럼 입력 마침·명령 반복)
    if ((ev.key === 'Enter' || ev.key === ' ' || ev.key === 'Tab') && !mod && keyboardControl(t)) return;
    if (ev.key === 'Escape') {
      ev.preventDefault();
      this.cancel();
      return;
    }
    // 입력기가 가로챈 첫 조합 키(Process·keyCode 229)를 명령행으로 보낼지는 표 셀 고르기가 보기 전에 정한다(377차 — 고른 셀이 있으면 셀 편집기가 받는다, tablecell.ts 29차)
    const imeFirst = (ev.key === 'Process' || composing(ev)) && !this.subSelections.some((s) => s.active());
    if (this.interceptKey(ev)) {
      ev.preventDefault();
      return;
    }
    if ((ev.key === 'Enter' || ev.key === ' ') && !mod) {
      ev.preventDefault();
      this.pressEnter(false, ev.repeat);
      return;
    }
    if (ev.key === 'Delete' || (ev.key === 'Backspace' && !this.request)) {
      ev.preventDefault();
      // 보기 모드는 누른 객체를 지우지 않는다(247차)
      if (!this.request && !this.viewOnly && this.active?.selection.size) void this.run('ERASE');
      return;
    }
    // 글자는 명령행으로. 휴대폰 보기 모드는 보내지 않는다(251차): 명령행이 숨어 있어 쌓이기만 하고(Enter는 넣지 않음) 편집 화면으로 바꾸면
    // 명령행에 남아 그 뒤에 친 글자와 엉뚱한 명령이 되었다(보기 모드의 x + 편집 화면의 l = XL). 아무것도 하지 않고 기본 동작도 막지 않는다.
    // AltGr(윈도는 Ctrl+Alt)·맥 Option으로 친 특수 글자도 글자다(452차 — keys.ts typedChar: 독일어 자판의 상대 좌표 @·{·[·€를 버렸다)
    if (typedChar(ev) && ev.key !== ' ' && !this.viewOnly) {
      ev.preventDefault();
      this.cmd.typeChar(ev.key);
    } else if (imeFirst && !mod && !ev.altKey && !this.viewOnly) {
      // 입력기가 가로챈 첫 조합 키(Process·keyCode 229 — 글자가 오지 않는다, 377차): 명령행에 초점만 옮겨 조합이 거기서 이어지게 한다.
      // 기본 동작은 막지 않는다(tablecell.ts 29차 꼴). 전에는 버려지고 초점도 그대로라 그 뒤 글자도 명령행에 가지 않았다
      this.cmd.focus();
    }
  }

  toggleOsnap(): void {
    this.osnapOn = !this.osnapOn;
    // 켜기·끄기를 끼우면 번역층이 옮기지 않아(틀 {0}) 통째 글로 쓴다(118차 — 아래 토글도 같다)
    this.cmd.print(this.osnapOn ? '<객체 스냅 켜기>' : '<객체 스냅 끄기>');
    this.ui.refreshStatus();
  }

  toggleGrid(on = !this.gridOn): void {
    this.gridOn = on;
    this.cmd.print(this.gridOn ? '<격자 켜기>' : '<격자 끄기>');
    this.view.requestOverlay();
    this.ui.refreshStatus();
  }

  toggleSnap(on = !this.snapOn): void {
    this.snapOn = on;
    this.cmd.print(this.snapOn ? '<스냅 켜기>' : '<스냅 끄기>');
    this.ui.refreshStatus();
  }

  /** 격자 스냅: 스냅 기준점에서 간격의 배수로 */
  private snapToGrid(w: Pt): Pt {
    const st = this.active;
    if (!st || st.msVp) return w;
    const s = st.snap;
    const u = currentUcs(st);
    const q = toUcs(u, w);
    return toWcs(u, { x: s.baseX + Math.round((q.x - s.baseX) / s.x) * s.x, y: s.baseY + Math.round((q.y - s.baseY) / s.y) * s.y });
  }

  toggleOrtho(): void {
    // 직교와 극좌표 추적은 함께 켤 수 없다(켜면 극좌표 추적 — AUTOSNAP 8 — 을 끈다)
    this.orthoOn = !this.orthoOn;
    this.cmd.print(this.orthoOn ? '<직교 켜기>' : '<직교 끄기>');
    this.ui.refreshStatus();
  }

  /** F10·Ctrl+U·상태 막대 단추: AUTOSNAP 8을 뒤집는다(켜면 직교를 끈다) */
  togglePolar(): void {
    this.polarOn = !this.polarOn;
    this.cmd.print(this.polarOn ? '<극좌표 켜기>' : '<극좌표 끄기>');
    this.ui.refreshStatus();
  }

  toggleDyn(): void {
    this.dynOn = !this.dynOn;
    if (!this.dynOn) {
      this.view.overlay.dynInput = null;
      this.view.overlay.dynFields = null;
      this.view.requestOverlay();
    }
    this.cmd.print(this.dynOn ? '<동적 입력 켜기>' : '<동적 입력 끄기>');
    this.ui.refreshStatus();
  }

  /** F11·상태 막대 단추: AUTOSNAP 16을 뒤집는다(끄면 획득점을 지운다 — applySettings) */
  toggleOtrack(): void {
    this.otrackOn = !this.otrackOn;
    this.cmd.print(this.otrackOn ? '<객체 스냅 추적 켜기>' : '<객체 스냅 추적 끄기>');
    this.ui.refreshStatus();
  }

  cycleDoc(d: number): void {
    if (!this.docs.length) return;
    const i = this.active ? this.docs.indexOf(this.active) : -1;
    this.activate(this.docs[(i + d + this.docs.length) % this.docs.length]!);
  }

  cycleLayout(d: number): void {
    const st = this.active;
    if (!st) return;
    const keys = st.layouts.map((l) => tableKey(l.blockName));
    const i = keys.indexOf(st.space);
    void this.trySetSpace(keys[(i + d + keys.length) % keys.length]!);
  }

  /** 선택한 객체(없으면 고르게 한다) */
  async selectedOrPick(ctx: CommandContext, prompt = '객체 선택:'): Promise<string[]> {
    const st = this.active!;
    if (st.selection.size) return [...st.selection];
    const out: string[] = [];
    for (;;) {
      const r = await ctx.getEntity(out.length ? `${prompt} (Enter = 끝)` : prompt);
      if ('enter' in r) break;
      if ('handle' in r) {
        out.push(r.handle);
        this.setSelection([r.handle], 'add');
      }
      if (out.length && 'handle' in r && st.selection.size) continue;
    }
    return out;
  }

  /** 선택 하이라이트 형상(오버레이) */
  geometryOf(handle: string): OverlayGeom | null {
    return this.picker()?.geometry(handle) ?? null;
  }
}

/** 최근 목록 앞에 넣는다(같은 것은 앞으로, 열 개까지) */
function remember(list: string[], v: string): void {
  const t = v.trim();
  if (!t) return;
  const i = list.indexOf(t);
  if (i >= 0) list.splice(i, 1);
  list.unshift(t);
  if (list.length > 10) list.length = 10;
}

/** 같은 점(그립·획득점 비교) */
function samePt(a: Pt, b: Pt): boolean {
  return Math.abs(a.x - b.x) <= 1e-9 * Math.max(1, Math.abs(a.x) + Math.abs(a.y)) && Math.abs(a.y - b.y) <= 1e-9 * Math.max(1, Math.abs(a.x) + Math.abs(a.y));
}

/** 키를 받는 층(402차): 가장 가까운 대화 상자·메뉴·팔레트·글 편집기. 없으면 null — 앱 키 길(그리기 영역·명령행·리본·상태 막대) */
function keyLayer(t: Element | null): Element | null {
  return t?.closest?.('.dialog-back, .menu, .language-list, [role="dialog"], .palette, .te-wrap') ?? null;
}

/**
 * 누르고 있는 키의 되풀이 가운데 처음 누름만 할 것(402차): 층 안의 Enter(상자 확인·목록 넣기·단추 누르기 — 여러 줄 글 칸·편집 가능 칸의 줄 바꿈은 그대로)와
 * Delete(목록 지우기 — 다음 칸이 골라져 되풀이마다 하나씩 지웠다. 글 칸의 글자 지우기는 그대로), 층 밖에서 키보드로 고른 단추·링크·탭의 Enter
 * (Space처럼 한 번 — 브라우저는 Enter 되풀이마다 단추를 다시 누른다: 리본·상태 막대 단추가 명령을 거듭 시작하고 켜고 끄기를 뒤집었다)
 */
function onceRepeat(ev: KeyboardEvent, t: HTMLElement | null, layer: Element | null): boolean {
  if (!t) return false;
  const text = t.tagName === 'TEXTAREA' || t.isContentEditable;
  if (ev.key === 'Enter') return layer ? !text : keyboardControl(t);
  return ev.key === 'Delete' && !!layer && !text && t.tagName !== 'INPUT';
}

/** 두 번 누른 객체의 기본 편집 명령(표·참조·호 문자·여러 줄·해치·문자는 앞에서 처리). 없으면 null(특성 팔레트) */
export function dblClickCommand(e: Entity): string | null {
  switch (e.type) {
    case 'LWPOLYLINE':
    case 'POLYLINE':
      return 'PEDIT';
    case 'SPLINE':
      return e.helix ? 'QUICKPROPERTIES' : 'SPLINEDIT';
    case 'INSERT':
      return 'BEDIT';
    case 'LINE':
    case 'CIRCLE':
    case 'ARC':
    case 'ELLIPSE':
    case 'POINT':
    case 'RAY':
    case 'XLINE':
    case 'SOLID':
    case 'TRACE':
    case '3DFACE':
    case 'LEADER':
    case 'WIPEOUT':
      return 'QUICKPROPERTIES';
    default:
      return null;
  }
}

/**
 * 두 번 누르기 판정: 객체를 고른 클릭 뒤 500ms(Windows 기본 두 번 누르기 간격) 안에 radius px(기본 4 — Windows 마우스 기본) 안쪽을 다시 눌렀는가.
 * 손가락 톡은 onClick이 손가락 고르기 거리(PICKBOX × 3)를 넘긴다(267차)
 */
export function isDoubleClickFollowUp(prev: { time: number; screen: Pt }, now: number, screen: Pt, radius = 4): boolean {
  return now - prev.time <= 500 && Math.hypot(screen.x - prev.screen.x, screen.y - prev.screen.y) <= radius;
}
