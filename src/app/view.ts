import { uiText } from './i18n-text';
import { uiTextGuarded } from './fileguard';
import { toast } from './ui/dom';
/**
 * 도면 영역: 카메라(확대·이동), WebGL 그리기, 배치·뷰포트, 오버레이(커서·선택·스냅·고무줄).
 * 그립 크기·십자선 길이·AutoSnap 표식기·휠 배율·시간에 민감한 오른쪽 클릭은 앱이 넣어 주는 prefs(settings.ts)를 따른다.
 */
import { type Ucs, currentUcs, isWorld, toUcs, toWcs } from './ucs';
import type { XrefPlacement } from './refs';
import { type ViewportModel, ltFactor } from './psltscale';
import { MODEL_SPACE, type ViewportEntity, tableKey } from '../core/model';
import earcut from 'earcut';
import { GLRenderer, type GpuScene, type ViewXf } from '../render/webgl';
import type { Camera, DocState, Tile } from './docstate';
import type { LoadPreview } from './loadpreview';
import { endlessIn } from './endless';
import { type DetailScene, type ShownXref, detailShows, viewportVisible, xrefDetailShows, xrefKey, xrefVisible } from './detail';
import { type PaperInfo, type ViewportXf, affineStretch, clipFrame, layoutViewports, paperInfo, viewportXf } from './scene';
import type { DisplayList } from '../render/displaylist';
import { AIM_HOLD_MS, MENU_HOLD_MS, aimCoverGap, aimPoint } from './aim';
import { type Box, placeLabel, placeTip } from './overlay-place';
import { RightDragGesture } from './rightdrag';
import { DEFAULT_SETTINGS, RightClickTimer, type Settings, crosshairArm, gripHalf, showSnapMarker, snapMarkerRadius, timedRightClick, wheelZoom } from './settings';
import { type LimitsRect, type VpView, allRect, fitScale, limitsScale, limitsView, lockedPaperCamera, paperScaledView, patchOf, rememberView, scaledView, validView, viewOf, viewOfCamera, windowView } from './vpzoom';

/** 자르기 경계(도면 좌표)를 화면 삼각형들로 */
function screenTris(poly: readonly number[], toScreen: (x: number, y: number) => readonly [number, number] | number[]): number[] {
  const px: number[] = [];
  for (let i = 0; i + 1 < poly.length; i += 2) px.push(...toScreen(poly[i]!, poly[i + 1]!));
  return earcut(px).flatMap((i) => [px[i * 2]!, px[i * 2 + 1]!]);
}

/** 뷰포트 화면표시 잠금 플래그 */
const VP_LOCKED = 0x4000;

export interface Pt {
  x: number;
  y: number;
}

export type SnapKind = 'end' | 'mid' | 'cen' | 'qua' | 'int' | 'nea' | 'ins' | 'nod' | 'per' | 'tan' | 'ext' | 'app' | 'gcen' | 'par';

export interface OverlayGeom {
  /** 월드 좌표 선분 [x0, y0, x1, y1, …] */
  segs: number[];
  /** 월드 좌표 삼각형 [x0, y0, x1, y1, x2, y2, …] (채움 강조) */
  tris?: number[];
  /** segs에서 화면에 보이는 것의 끝 자리(없으면 전부). 그 뒤는 설정으로 숨긴 테두리: 고르기와 강조에만 쓰고 스냅에는 쓰지 않는다(766차) */
  seen?: number;
  /** 끝없는 선(구성선 · 광선 — app/endless.ts). 쓰는 쪽이 보는 네모로 자른다 */
  endless?: number[];
  /** 네모 둘레의 것만 골랐거나 이은 형상이면 그 전의 것들: 객체의 온 형상, 네모로 자른 끝없는 선, 외부 참조의 그림(app/snap-exact.ts가 크기를 본다) */
  whole?: readonly OverlayGeom[];
  /** 이 다각형 [x, y, …] 안만 보인다: 배치 뷰포트로 본 모형 객체의 강조가 그 뷰포트 밖으로 나가지 않게(775차) */
  within?: readonly number[];
}

export interface OverlayState {
  cursor: Pt | null;
  crosshair: boolean;
  pickbox: number;
  windowRect: { a: Pt; b: Pt } | null;
  selection: OverlayGeom[];
  /** 명령 없이 고른 객체 안의 부분(표 셀 고르기 — 28차): 실선 테두리와 옅은 채움 */
  cells: OverlayGeom[];
  hover: OverlayGeom | null;
  grips: Pt[];
  snap: { p: Pt; kind: SnapKind; deferred?: boolean } | null;
  rubber: { pts: number[]; closed?: boolean; fill?: boolean; dashed?: boolean }[];
  /** 끌고 있는 객체 미리보기(이동·복사·회전 등) */
  ghost: OverlayGeom[];
  /** 추적 정렬선(극좌표·객체 스냅 추적): 시작점과 단위 방향 */
  tracks: { from: Pt; dir: Pt }[];
  /** 객체 스냅 추적 획득점 */
  acquired: Pt[];
  /** 누른 그립(빨강) */
  hotGrip: Pt | null;
  /** Shift+클릭으로 고른 핫 그립들(빨강) */
  hotGrips: Pt[];
  /** 커서가 올라간 그립(분홍) */
  hoverGrip: Pt | null;
  /** 동적 입력: 커서 옆에 보이는 입력 중인 글자 */
  dynInput: string | null;
  /** 동적 입력 칸(거리·각도 또는 X·Y). 있으면 dynInput 상자 대신 이 칸들을 그린다 */
  dynFields: { text: string; locked: boolean; active: boolean }[] | null;
  /** 올가미(화면 좌표 자취)와 종류 */
  lasso: { pts: Pt[]; mode: 'crossing' | 'window' | 'fence' } | null;
  /** 창·올가미를 끄는 동안 걸릴 객체(선택 미리보기) */
  preview: OverlayGeom[];
  marks: { p: Pt; text?: string }[];
  /** 빠른 측정의 그림(776차 — quickcmd.ts). 십자선 바로 아래에 그린다 */
  quick: ((q: QuickPaint) => void) | null;
  /** 방 면적표에 든 방들(777차 — roompanel.ts). 명령이 끝나도 남는다 */
  rooms: ((q: QuickPaint) => void) | null;
  /** 넣을 평면 치수(802차 — plandim-ui.ts). 판이 열린 동안 남는다 */
  plan: ((q: QuickPaint) => void) | null;
  /** 번호를 달 점과 잰 좌표의 차(803차 — pointset-ui.ts). 판이 열린 동안 남는다 */
  points: ((q: QuickPaint) => void) | null;
  /** 센 배관과 배선의 길(804차 — runqty-ui.ts). 판이 열린 동안 남는다 */
  runs: ((q: QuickPaint) => void) | null;
  /** 센 기호의 번호(808차 — symbolcount-ui.ts). 판이 열린 동안 남는다 */
  symbols: ((q: QuickPaint) => void) | null;
  /** 주차 구획(810차 — parking-ui.ts) */
  parking: ((q: QuickPaint) => void) | null;
  /** 관로 종단도(812차 — sewer-ui.ts) */
  sewer: ((q: QuickPaint) => void) | null;
  /** 철근 일람표(813차 — rebar-ui.ts) */
  rebar: ((q: QuickPaint) => void) | null;
  /** 보 · 기둥 물량(815차 — frame-ui.ts) */
  frame: ((q: QuickPaint) => void) | null;
  /** 벽 물량(816차 — wallqty-ui.ts) */
  walls: ((q: QuickPaint) => void) | null;
  /** 기초 · 슬래브 물량(817차 — slab-ui.ts) */
  slabs: ((q: QuickPaint) => void) | null;
  /** 철골 물량(831차 — steel-ui.ts) */
  steel: ((q: QuickPaint) => void) | null;
  /** 지붕 물량(827차 — roof-ui.ts) */
  roofs: ((q: QuickPaint) => void) | null;
  /** 포장 · 경계석 물량(828차 — pave-ui.ts) */
  paves: ((q: QuickPaint) => void) | null;
  /** 방수 · 단열 · 미장 물량(829차 — coat-ui.ts) */
  coats: ((q: QuickPaint) => void) | null;
  /** 천장 나누기(830차 — ceil-ui.ts) */
  ceils: ((q: QuickPaint) => void) | null;
  /** 물량 내역서(818차 — bill-ui.ts): 나눈 구역(832차)과, 판을 도면에 맞추는 일 */
  bill: ((q: QuickPaint) => void) | null;
  /** 평면에서 IFC 만들기(834차 — bim-ui.ts): 세울 벽과 방과 기둥 */
  bim: ((q: QuickPaint) => void) | null;
  /** 두 판의 물량 견주기(833차 — billdiff-ui.ts): 늘고 준 데 */
  billdiff: ((q: QuickPaint) => void) | null;
  /** 계단(811차 — stairs-ui.ts) */
  stairs: ((q: QuickPaint) => void) | null;
  /** 방의 전개도(819차 — elev-ui.ts) */
  elevs: ((q: QuickPaint) => void) | null;
  /** 타일 나누기(820차 — tile-ui.ts) */
  tiles: ((q: QuickPaint) => void) | null;
  /** 전기 회로(822차 — circuit-ui.ts) */
  circuits: ((q: QuickPaint) => void) | null;
  /** 조도 계산(823차 — light-ui.ts) */
  lights: ((q: QuickPaint) => void) | null;
  /** 덮는 범위(824차 — cover-ui.ts) */
  covers: ((q: QuickPaint) => void) | null;
  /** 지반의 삼각망과 등고선, 깎는 데와 쌓는 데(805차 — terrain-ui.ts). 판이 열린 동안 남는다 */
  ground: ((q: QuickPaint) => void) | null;
  /** 비교에서 바뀐 것의 번호(788차 — comparenumbers.ts). 목록이 열린 동안 남는다 */
  changes: ((q: QuickPaint) => void) | null;
  /** 덧그림에서 누를 수 있는 것(화면의 번호 — 789차)이 그 자리에 있는지. press면 누른다. 명령이 없을 때만 묻는다 */
  hit: ((s: Pt, touch: boolean, press: boolean) => boolean) | null;
  /** 커서 옆 동적 입력 문구 */
  tip: string | null;
  /** 정밀 조준 중(터치 길게 누르기): 커서에 고리를 두르고 툴팁은 커서 위에(아래에는 손가락) */
  aim: boolean;
}

/** 빠른 측정이 그리는 데 쓰는 것. W = 도면 좌표를 화면으로, dark = 바탕이 어두운지, area = 그릴 수 있는 네모, avoid = 글이 피할 자리(떠 있는 판과 십자선), covers = 떠 있는 판만 */
export interface QuickPaint {
  g: CanvasRenderingContext2D;
  W(x: number, y: number): Pt;
  dark: boolean;
  area: Box;
  avoid: Box[];
  covers: Box[];
  cursor: Pt | null;
}

export interface GridInfo {
  x: number;
  y: number;
  major: number;
  baseX: number;
  baseY: number;
  limits?: [number, number, number, number];
  /** UCS에 맞춘 격자 */
  ucs: Ucs;
}

export interface ViewEvents {
  move(world: Pt, screen: Pt, ev: PointerEvent): void;
  down(world: Pt, screen: Pt, ev: PointerEvent): void;
  click(world: Pt, screen: Pt, ev: PointerEvent): void;
  drag(a: Pt, b: Pt, done: boolean, ev: PointerEvent): void;
  /** held: 시간에 민감한 오른쪽 클릭(SHORTCUTMENU 16)이 켜져 있을 때 누른 시간(밀리초). 모르면 없다 */
  context(world: Pt, screen: Pt, ev: MouseEvent, held?: number): void;
  /** 마우스·펜의 오른쪽 버튼을 눌렀다: 여기서 끌 수 있으면(고른 객체 위) true — 그러면 끌기·놓기를 rightDrag로 알린다 */
  rightDown?(world: Pt, screen: Pt, ev: PointerEvent): boolean;
  /** 오른쪽 버튼 끌기(화면 좌표 — a 누른 자리, b 지금 자리): move 끄는 중, drop 놓았다, cancel 포인터가 취소됐다 */
  rightDrag?(a: Pt, b: Pt, phase: 'move' | 'drop' | 'cancel', ev: PointerEvent): void;
  dblclick(world: Pt, screen: Pt, ev: MouseEvent): void;
  leave(): void;
  viewChanged(): void;
  /** MSPACE에서 확대·이동이 뷰포트의 뷰를 바꿀 때 */
  viewportView?(vp: ViewportEntity, patch: Pick<ViewportEntity, 'viewHeight' | 'viewCenter'>, hand?: boolean): void;
}

/** 측정 결과 글(12px 고정폭)의 기준선 위·아래 높이(자리 고르기) */
const LABEL_ASC = 10;
const LABEL_DESC = 3;

const DARK_BG = 0x212830;
const LAYOUT_BG = 0x3b414b;
/** 화면의 네모 [왼쪽, 위, 너비, 높이] */
type ScreenRect = [number, number, number, number];
/** 강조 그림의 범위(그림은 지은 뒤 바뀌지 않는다) */
const drawnBox = new WeakMap<OverlayGeom, [number, number, number, number]>();

/** 덧그림에 긋는 형상 하나(커서가 올라간 것 · 미리보기 · 고른 것 · 끌고 있는 것) */
interface Lit {
  geom: OverlayGeom;
  color: string;
  width: number;
  dash: number[] | null;
  fill: string;
}
/** 강조의 선분과 삼각형이 이보다 많으면 그려 둔 그림을 쓴다 */
const LIT_MANY = 2000;

/** 그래픽 문맥을 잃은 동안의 안내(408차) */
const CONTEXT_LOST_TEXT = '그래픽을 다시 준비하는 중…';
/**
 * 692차(WebGL 규격 — 문맥 되돌림은 「Await a restorable drawing buffer」로 기한이 없어 브라우저가 끝내 되돌려 주지 않을 수 있다; SKP 480과 같은 꼴):
 * 잃은 뒤 이만큼 되찾지 못하면 안내를 할 일로 바꾼다(전에는 「다시 준비하는 중」이 끝까지 남아 할 일 안내가 없었다). 되찾으면 거두고, 잃을 때마다 새로 건다
 */
const CONTEXT_STUCK_MS = 10_000;
const CONTEXT_STUCK_TEXT = '브라우저가 그래픽 장치를 아직 되돌려 주지 않았습니다. 계속 이대로면 페이지를 새로 고친 뒤 도면을 다시 여십시오.';

/** canvasUiFont가 읽은 UI 글꼴 목록(화면 언어 html lang마다 하나) */
let uiFontFamily: { lang: string; family: string } | null = null;

/**
 * 덧그림 캔버스 2D font 값: 크기(px) + 앱 UI 글꼴 목록(CSS 변수 --font의 실제 값 — 화면 언어마다 다르다, styles.css).
 * 캔버스 font는 CSS font 값만 읽고 var() 같은 CSS 전용 꼴이 든 값은 통째로 버린다(HTML 표준 canvas font — 그러면 앞 값 그대로).
 * 덧그림의 UCS 아이콘 글·블록 기준점 글·구속 글이 「크기px var(--font, sans-serif)」를 넣어 늘 10px sans-serif로 그려졌다(740차).
 * 덧그림은 포인터가 움직일 때마다 그리므로 화면 언어가 바뀔 때만 다시 읽는다. 스타일이 없으면(노드 시험) sans-serif
 */
export function canvasUiFont(px: number): string {
  const root = typeof document === 'undefined' ? null : document.documentElement;
  const lang = root?.lang ?? '';
  if (uiFontFamily?.lang !== lang) {
    const v = root && typeof getComputedStyle === 'function' ? getComputedStyle(root).getPropertyValue('--font').trim() : '';
    if (!v || /\b(?:var|env|attr|calc)\(/i.test(v)) return `${px}px sans-serif`;
    uiFontFamily = { lang, family: v };
  }
  return `${px}px ${uiFontFamily.family}`;
}

function rgbF(c: number): [number, number, number] {
  return [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
}

export class CadView {
  readonly el: HTMLDivElement;
  readonly glCanvas: HTMLCanvasElement;
  readonly ovCanvas: HTMLCanvasElement;
  readonly renderer: GLRenderer;
  private readonly ctx2d: CanvasRenderingContext2D;
  state: DocState | null = null;
  overlay: OverlayState = emptyOverlay();
  lwDisplay = false;
  modelBg = DARK_BG;
  /** 화면 설정(GRIPSIZE·CURSORSIZE·AUTOSNAP·표식기 크기·ZOOMFACTOR·SHORTCUTMENU …). 앱이 시스템 변수를 읽어 넣는다(settings.ts) */
  prefs: Settings = { ...DEFAULT_SETTINGS };
  private w = 1;
  private h = 1;
  private dpr = 1;
  private dirty = true;
  private raf = 0;
  private events: ViewEvents | null = null;
  // 입력 상태
  private panning: { x: number; y: number; cam: Camera } | null = null;
  private leftDown: { x: number; y: number; dragging: boolean } | null = null;
  private lastMiddle = 0;
  private touches = new Map<number, Pt>();
  private pinch: { d: number; mid: Pt; cam: Camera; world: Pt } | null = null;
  /** 정밀 조준 중인 손가락과 길게 누르기 타이머. 떼어 누르기를 넘기는 동안은 aimRelease */
  private aim: { id: number } | null = null;
  private aimTimer = 0;
  private aimRelease = false;
  /** 이 누름이 길게 누르기 메뉴를 이미 열었는지(751차) */
  private holdMenu = false;
  /** 손가락 하나를 누른 자리의 타일(touchTileAt): 다른 타일을 활성으로 바꾼 누르기면 'activate', 타일 고르기 중이면 그 번호 */
  private touchTile: number | 'activate' | null = null;
  /** 길게 눌러 정밀 조준을 쓸지(앱: 휴대폰 보기 모드이거나 명령이 입력을 기다릴 때). 없으면 쓰지 않는다 */
  aimEnabled: (() => boolean) | null = null;
  /** 보기 위에 떠 있는 판(명령행·휴대폰 보기 모드의 측정 띠 …)의 보기 기준 상자(앱이 넣는다). 측정 결과 글·커서 툴팁이 비킨다 */
  covers: (() => Box[]) | null = null;
  /** 배치 맞춤 보기가 비킬 명령행의 상자(앱이 넣는다 — 746차) */
  fitCover: (() => Box | null) | null = null;
  /** 마지막으로 그린 측정 결과 글 상자(보기 좌표 — 시험·헤드리스 확인용) */
  labelBoxes: Box[] = [];
  /** 마지막으로 그린 커서 툴팁(동적 입력 상자 포함) 상자. 없으면 null */
  tipBox: Box | null = null;

  /** 정밀 조준 중인지(조준을 떼어 넘기는 누르기 포함) — 앱은 이때 터치여도 커서·스냅 미리보기를 보인다 */
  get aiming(): boolean {
    return !!this.aim || this.aimRelease;
  }

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'drawing';
    this.glCanvas = document.createElement('canvas');
    this.ovCanvas = document.createElement('canvas');
    this.ovCanvas.className = 'overlay';
    // 화면 낭독기(434차 — WCAG 1.1.1): 도면 캔버스는 그림 「도면」, 설명은 지금 도면 탭·배치 탭 글(ui/shell.ts가 id를 단다). 연 도면이 없으면
    // 숨긴다(setState). 덧그림 캔버스(커서·그립·스냅 표지 — 같은 자리에 겹쳐 그림, 뜻은 명령행·상태 막대 글)는 늘 숨긴다
    this.glCanvas.setAttribute('role', 'img');
    this.glCanvas.setAttribute('aria-label', '도면');
    this.glCanvas.setAttribute('aria-describedby', 'filetab-current layouttab-current');
    this.glCanvas.setAttribute('aria-hidden', 'true');
    this.ovCanvas.setAttribute('aria-hidden', 'true');
    this.el.append(this.glCanvas, this.ovCanvas);
    parent.append(this.el);
    this.renderer = new GLRenderer(this.glCanvas);
    this.ctx2d = this.ovCanvas.getContext('2d')!;
    new ResizeObserver(() => this.resize()).observe(this.el);
    // 그래픽 장치가 문맥을 거두면(휴대폰이 앱을 뒤로 보냄·잠자기·드라이버 재시작·오래된 문맥 거두기) 되찾게 하고, 되찾으면 셰이더와 장면을 다시 올린다.
    // 잃은 동안 도면 칸이 말없이 비지 않게 알림 줄에 「다시 준비하는 중」 하나를 두고(시간으로 닫지 않음 — 알림 영역이 한 번 읽음) 되찾으면 뗀다(408차).
    // 되찾음 사건이 왔는데 그새 또 잃었으면 다음 되찾음에 맡긴다 — 잃은 문맥에 셰이더를 만들면 compile이 「셰이더 오류」를 던졌다(잡히지 않은 오류)
    // 692차: 잃은 뒤 10초 안에 되찾지 못하면 안내를 할 일로 바꾸고(SKP 480 꼴), 잃은 동안 브라우저 인쇄의 빈 도면 칸에 까닭 한 줄(printNote — SKP 481 꼴)
    this.glCanvas.addEventListener('webglcontextlost', (ev) => {
      ev.preventDefault();
      if (this.lostNote) return;
      this.lostNote = toast(CONTEXT_LOST_TEXT, 'info', 0);
      this.printNote(CONTEXT_LOST_TEXT);
      clearTimeout(this.stuck);
      this.stuck = setTimeout(() => {
        if (!this.lostNote) return;
        this.lostNote.remove();
        this.lostNote = toast(CONTEXT_STUCK_TEXT, 'info', 0);
        this.printNote(CONTEXT_STUCK_TEXT);
      }, CONTEXT_STUCK_MS);
    });
    this.glCanvas.addEventListener('webglcontextrestored', () => {
      if (this.renderer.gl.isContextLost()) return;
      clearTimeout(this.stuck);
      this.printNote(null);
      this.lostNote?.remove();
      this.lostNote = null;
      this.renderer.init();
      this.onRestore?.();
      this.requestRender();
      for (const done of this.restoreWaits) done();
      this.restoreWaits.clear();
    });
    this.resize();
    this.watchDpr();
    this.bindInput();
  }

  /**
   * 화면 배율만 바뀌어도(창을 배율이 다른 모니터로 옮김·브라우저 확대 — 391차) 그리기 버퍼를 맞춘다. ResizeObserver는 CSS 크기만 보아 창 크기가 그대로면
   * 오지 않아, 버퍼가 옛 배율로 남아 흐리거나(1 → 2) 쓸데없이 크게(2 → 1) 그렸다. 지금 배율의 resolution 질의가 바뀌면 한 번 맞추고 새 배율로 다시 건다
   */
  private watchDpr(): void {
    if (typeof matchMedia !== 'function') return;
    matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`)?.addEventListener?.(
      'change',
      () => {
        this.resize();
        this.watchDpr();
      },
      { once: true },
    );
  }

  /** 문맥 복구 뒤 장면을 다시 올리는 함수(앱이 넣는다) */
  onRestore: (() => void) | null = null;
  /** 문맥을 잃은 동안 띄운 「다시 준비하는 중」 알림(408차 — 692차: 10초 뒤에는 할 일 안내) */
  private lostNote: HTMLElement | null = null;
  /** 692차: 잃은 뒤 할 일 안내로 바꾸는 시계와 잃은 동안 도면 캔버스 바로 앞의 인쇄용 한 줄 */
  private stuck: ReturnType<typeof setTimeout> | undefined;
  private printLine: HTMLElement | null = null;
  private readonly restoreWaits = new Set<() => void>();

  /**
   * 692차: 잃은 동안 브라우저 인쇄의 빈 도면 칸에 까닭 한 줄 — 388차 인쇄 규칙이 알림을 종이에서 빼서 빈 칸만 찍혔다(MDN beforeprint: 인쇄에 낼 것은 먼저 @media print로;
   * SKP 481 꼴). 도면 캔버스 바로 앞에 두고 화면에서는 숨기며 인쇄에서만 이 줄을 보이고 뒤의 빈 캔버스를 숨긴다(styles.css .gl-print-note). 화면 읽기에는 같은 글의
   * 알림이 있어 접근성 나무에서 뺀다. null이면 거둔다
   */
  private printNote(text: string | null): void {
    if (!text) {
      this.printLine?.remove();
      this.printLine = null;
      return;
    }
    this.printLine ??= document.createElement('p');
    this.printLine.className = 'gl-print-note';
    this.printLine.setAttribute('aria-hidden', 'true');
    this.printLine.textContent = text;
    if (this.printLine.nextElementSibling !== this.glCanvas) this.glCanvas.before(this.printLine);
  }

  /**
   * 그래픽 문맥을 되찾을 때까지(장면을 다시 올린 뒤) 기다린다 — 잃은 캔버스는 빈 그림을 내줘 그림 내보내기가 빈 PNG·배경만 칠한 JPEG를 저장했다(408차).
   * 잃지 않았으면 곧바로 참, ms 안에 되찾지 못하면 거짓
   */
  whenRestored(ms: number): Promise<boolean> {
    if (!this.renderer.gl.isContextLost()) return Promise.resolve(true);
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        resolve(true);
      };
      const timer = setTimeout(() => {
        this.restoreWaits.delete(done);
        resolve(false);
      }, ms);
      this.restoreWaits.add(done);
    });
  }
  /** 가운데 버튼 두 번 누르기의 전체 보기(앱이 넣는다 — 미뤄 둔 다시 그리기를 먼저 끝낸다). 없으면 바로 전체 보기 */
  onZoomExtents: (() => void) | null = null;
  /** 외부 참조 장면(앱이 연결한 참조 파일). 문서 번호·참조 블록 이름(대문자)으로 찾는다 */
  xrefPlacements: ((st: DocState, list: DisplayList, visible: (style: number) => boolean, vpFrozen?: ReadonlySet<string>, lt?: number) => XrefPlacement[]) | null = null;
  /** 뷰포트에서 쓸 모형 장면(PSLTSCALE 변형 포함) */
  viewportModel: ((st: DocState, vx: ViewportXf) => ViewportModel | null) | null = null;

  /**
   * 표시 목록의 외부 참조 인스턴스를 그린다(참조 장면을 인스턴스 변환으로).
   * hostStyles는 호스트 장면의 스타일 표(블록 참조의 도면층이 동결되었으면 건너뛴다). at은 깊이 확대에 쓸 그린 자리와 보이는 네모(목록 좌표).
   * lt는 이 목록의 무늬 선에 걸린 배율(xreflt.ts — 참조의 점선도 같은 배율로).
   * within은 이미 걸린 다각형 뷰포트의 경계(화면 삼각형 — XCLIP과 겹친 곳만 그린다, 760차)
   */
  private drawXrefs(at: { key: string; vis: [number, number, number, number] } | null, list: DisplayList | undefined, xf: ViewXf, lwScale: number, dark: boolean, bg: number, hostStyles: Float32Array | null, toScreen: (x: number, y: number) => [number, number], lt?: number, vpFrozen?: ReadonlySet<string>, within: number[] | null = null): boolean {
    const s = this.state;
    if (!s || !list?.xrefs?.length || !this.xrefPlacements) return false;
    const r = this.renderer;
    let drew = false;
    for (const p of this.xrefPlacements(s, list, hostStyles ? (st) => hostStyles[st * 8 + 5]! > 0 : () => true, vpFrozen, lt)) {
      const [a, b, c, d, ex, fy] = p.m;
      const A = xf.A;
      const dx = ex - xf.refX;
      const dy = fy - xf.refY;
      const xxf: ViewXf = {
        A: [A[0] * a + A[2] * b, A[1] * a + A[3] * b, A[0] * c + A[2] * d, A[1] * c + A[3] * d],
        refX: 0,
        refY: 0,
        tx: A[0] * dx + A[2] * dy + xf.tx,
        ty: A[1] * dx + A[3] * dy + xf.ty,
      };
      const clips = (p.clips ?? []).map((c) => screenTris(c, toScreen)).filter((t) => t.length);
      if (clips.length) r.stencilClip(within, ...clips);
      r.clearDepth();
      const vis = at && xrefVisible(p, at.vis, clipFrame(p.clips));
      const key = at && vis ? xrefKey(at.key, p) : '';
      if (vis) this.shownXrefs.set(key, { p, vis, scale: affineStretch(xxf.A) / this.dpr });
      const fine = key ? this.layoutDetails.get(key) : undefined;
      if (vis && xrefDetailShows(fine, p, vis)) {
        const byName = new Map(p.file.layers.map((l, i) => [tableKey(l.name), p.layers[i]]));
        r.setStyles(fine.scene.styleData((k) => byName.get(k), dark, bg, this.lwDisplay, undefined, undefined, p.block));
        r.draw(fine.scene.gpu, xxf, { lwScale, bg: rgbF(bg) });
      } else {
        r.setStyles(p.file.scene.styleData(p.layers, p.key, dark, bg, this.lwDisplay, undefined, undefined, undefined, p.block));
        r.draw(p.file.scene.gpu, xxf, { lwScale, bg: rgbF(bg) });
      }
      if (clips.length) r.stencilClip(within);
      drew = true;
    }
    if (drew) r.clearDepth();
    return drew;
  }

  /** 깊이 확대용 세부 장면(detail.ts가 만들고 버린다). region 안이고 편집 세대가 같을 때만 기본 장면 대신 그린다 */
  detail: DetailScene | null = null;
  /** 배치의 세부 장면(757차): 뷰포트 핸들마다 모형, 빈 열쇠는 종이 공간. 외부 참조의 것은 xrefKey(758차 — 모형을 볼 때도) */
  readonly layoutDetails = new Map<string, DetailScene>();
  /** 마지막에 그린 외부 참조(xrefKey마다) — detail.ts가 세부 장면을 만들 것 */
  readonly shownXrefs = new Map<string, ShownXref>();

  /** 화소 배율(CSS 픽셀 하나에 장치 픽셀 몇 개) */
  get pixelRatio(): number {
    return this.dpr;
  }

  /** 배치를 볼 때 종이 1이 몇 CSS 픽셀인지와 보이는 종이 범위(모형 공간으로 들어가 있어도) */
  paperView(): { scale: number; visible: [number, number, number, number] } {
    this.paperCam = true;
    try {
      return { scale: this.camera().scale, visible: this.visibleRect() };
    } finally {
      this.paperCam = false;
    }
  }

  on(events: ViewEvents): void {
    this.events = events;
  }

  /** 처음 맞춘 뒤(404차 — 같은 크기·배율이면 건너뛰는 거르기가 처음 한 번은 맞추게) */
  private sized = false;
  /** 크기 0(숨긴 틀)에서 저절로 맞춘 첫 화면 카메라(414차) — 처음 커질 때 그대로면 다시 맞춘다 */
  private hiddenFit: Camera | null = null;

  resize(): void {
    const r = this.el.getBoundingClientRect();
    const w = Math.max(1, r.width);
    const h = Math.max(1, r.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    // 크기·화소 배율이 그대로면 아무것도 하지 않는다(404차 — 브라우저 확대 한 번에 배율 질의 change와 ResizeObserver가 둘 다 불러 도면 전체를 같은
    // 틀에 두 번 그렸고, 시작 때도 ResizeObserver 첫 알림이 한 번 더 그렸다)
    if (this.sized && w === this.w && h === this.h && dpr === this.dpr) return;
    const was = this.sized ? this.area() : null;
    const moved = this.sized && (w !== this.w || h !== this.h);
    this.sized = true;
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.renderer.resize(this.w, this.h, this.dpr);
    this.ovCanvas.width = Math.round(this.w * this.dpr);
    this.ovCanvas.height = Math.round(this.h * this.dpr);
    if (was) {
      const now = this.area();
      this.keepHeld(now.x + now.w / 2 - (was.x + was.w / 2), now.y + now.h / 2 - (was.y + was.h / 2));
    }
    // 숨긴 틀(크기 0 — 다른 웹페이지가 감춰 둔 iframe)에서 연 도면은 첫 화면을 1×1에 맞춰 틀이 커지면 점 하나였다(414차): 그 카메라가 그대로면 처음 커질 때
    // 다시 맞춘다(손댄·저장된 보기는 그대로)
    const fit = this.hiddenFit;
    if (fit && w > 1 && h > 1) {
      this.hiddenFit = null;
      if (this.state?.cameras.get(this.state.space) === fit) this.zoomExtents(false);
    }
    // 크기가 바뀌면 캔버스가 지워지므로 화면에 나가기 전에 바로 다시 그린다(깜박임 방지)
    this.dirty = false;
    this.renderGL();
    this.renderOverlay();
    // 보이는 도면 영역이 바뀌었다(404차): 화면 이동·확대처럼 앱에 알려 빠른 특성 창 자리·깊이 확대 세부 장면을 새 영역에 맞춘다(전에는 다음 이동까지
    // 옛 자리 — 창이 줄면 그리기 영역 밖). 배율만 바뀐 것은 보이는 영역이 그대로라 알리지 않는다
    if (moved) this.events?.viewChanged();
  }

  /**
   * 끌기 도중 그리기 영역 크기가 바뀌면(404차 — 휴대폰을 돌림·창 크기·브라우저 확대): 화면은 가운데 기준이라 같은 화면 점이 다른 도면 점이 된다.
   * 누른 채 둔 화면 점(창 고르기 시작점·화면 이동 기준·덧그림의 올가미 점 — 앱 Lasso와 같은 배열)을 가운데가 옮긴 만큼 옮겨 같은 도면 점을 가리키게
   * 한다(끌기는 이어 간다 — 떼면 고르기·이동이 그 도면 점으로 끝난다). 전에는 크기 바뀜의 절반만큼 다른 도면 점으로 튀었다. 확대 짝(pinch)은 도면 점을 쥐어 그대로
   */
  private keepHeld(dx: number, dy: number): void {
    if (!dx && !dy) return;
    for (const p of [this.leftDown, this.panning, ...(this.overlay.lasso?.pts ?? [])]) {
      if (!p) continue;
      p.x += dx;
      p.y += dy;
    }
  }

  get width(): number {
    return this.w;
  }

  get height(): number {
    return this.h;
  }

  setState(s: DocState | null): void {
    this.state = s;
    // 도면이 열려 있으면 시스템 커서 대신 십자선을 그린다
    this.el.classList.toggle('cursor-none', !!s);
    if (s) this.glCanvas.removeAttribute('aria-hidden');
    else this.glCanvas.setAttribute('aria-hidden', 'true');
    // 선택 상자 크기(PICKBOX)는 도면이 바뀌어도 그대로
    const pickbox = this.overlay.pickbox;
    this.overlay = emptyOverlay();
    this.overlay.pickbox = pickbox;
    this.requestRender();
  }

  // -------------------------------------------------------------------------
  // 카메라
  // -------------------------------------------------------------------------

  /** 배치 그리기 중: MSPACE여도 종이 카메라를 쓴다 */
  private paperCam = false;

  camera(): Camera {
    const s = this.state;
    if (!s) return { cx: 0, cy: 0, scale: 1 };
    if (s.msVp && !this.paperCam) {
      const m = this.msInfo(s);
      if (m) {
        // 모형 → 종이(뷰포트 변환) → 화면(종이 카메라). 비틀림 없는 뷰포트만 들어온다
        const { vp, vx, paper } = m;
        return { cx: vx.refX + (paper.cx - vp.center.x) / vx.k, cy: vx.refY + (paper.cy - vp.center.y) / vx.k, scale: paper.scale * vx.k };
      }
    }
    const space = s.msVp ? s.msVp.layout : s.space;
    let c = s.cameras.get(space);
    if (!c) {
      c = { cx: 0, cy: 0, scale: 1 };
      s.cameras.set(space, c);
      if (!s.msVp) {
        this.zoomExtents(false);
        c = s.cameras.get(space)!;
        if (this.w <= 1 || this.h <= 1) this.hiddenFit = c;
      }
    }
    return c;
  }

  /**
   * MSPACE의 활성 뷰포트와 그 변환, 종이 카메라. 뷰포트 찾기는 `DocState.msViewportEntity` 한 곳(695차 — 전에는 객체 색인으로 따로 찾아,
   * 한 핸들을 두 객체가 나눈 깨진 파일에서 카메라는 색인이 쥔 다른 뷰포트로, VP 동결은 그 배치의 뷰포트로 셌다)
   */
  msInfo(s: DocState): { vp: ViewportEntity; vx: ViewportXf; paper: Camera } | null {
    const e = s.msViewportEntity;
    if (!e || !s.msVp) return null;
    const paper = s.cameras.get(s.msVp.layout);
    if (!paper) return null;
    return { vp: e, vx: viewportXf(s.doc, e), paper };
  }

  /** 화면 점 → 종이 좌표(MSPACE에서도 배치 좌표) */
  paperPoint(x: number, y: number): Pt {
    this.paperCam = true;
    try {
      return this.screenToWorld(x, y);
    } finally {
      this.paperCam = false;
    }
  }

  /** MSPACE의 활성 뷰포트와 화면표시 잠금(종이 카메라로 그리는 중이면 없다) */
  private msZoom(): { vp: ViewportEntity; vx: ViewportXf; paper: Camera; locked: boolean } | null {
    const s = this.state;
    const m = s?.msVp && !this.paperCam ? this.msInfo(s) : null;
    return m ? { ...m, locked: (m.vp.flags & VP_LOCKED) !== 0 } : null;
  }

  /** 공간 key의 지금 카메라를 이전 화면 목록에 남긴다 */
  private rememberCamera(s: DocState, key: string): void {
    const prev = s.cameras.get(key);
    if (!prev) return;
    const list = s.prevCameras.get(key) ?? [];
    list.push({ ...prev });
    if (list.length > 30) list.shift();
    s.prevCameras.set(key, list);
  }

  /**
   * MSPACE(잠기지 않은 뷰포트): 뷰포트의 뷰를 바꾼다(도움말 ZOOM — 줌은 현재 뷰포트의 뷰를 바꾼다).
   * remember면 바꾸기 전 뷰를 그 뷰포트의 이전 뷰로 남긴다(ZOOM 이전)
   */
  private setViewportView(vp: ViewportEntity, paper: Camera, v: VpView, remember: boolean): void {
    const s = this.state;
    if (!s || !validView(v)) return;
    // 화면 배율(종이 배율 × 뷰포트 축척)이 카메라 한도 밖이면 한도로
    const scale = (paper.scale * vp.height) / v.viewHeight;
    const clamped = clampScale(scale);
    const view = clamped === scale ? v : { ...v, viewHeight: (paper.scale * vp.height) / clamped };
    if (remember) {
      const list = s.vpPrevViews.get(vp.handle) ?? [];
      rememberView(list, vp);
      s.vpPrevViews.set(vp.handle, list);
    }
    this.events?.viewportView?.(vp, patchOf(vp, view), !remember);
    this.requestRender();
    this.events?.viewChanged();
  }

  private setCamera(c: Camera, remember = true): void {
    const s = this.state;
    if (!s) return;
    const m = this.msZoom();
    if (s.msVp && m) {
      if (m.locked) {
        // 잠긴 뷰포트: 뷰는 그대로 두고 배치(종이 공간) 전체를 확대·이동한다(도움말 "To Lock the Scale of a Layout Viewport")
        if (remember) this.rememberCamera(s, s.msVp.layout);
        const p = lockedPaperCamera(m.vp, c);
        s.cameras.set(s.msVp.layout, { ...p, scale: clampScale(p.scale) });
        this.requestRender();
        this.events?.viewChanged();
      } else this.setViewportView(m.vp, m.paper, viewOfCamera(m.vp, c, m.paper), remember);
      return;
    }
    if (remember) this.rememberCamera(s, s.space);
    s.cameras.set(s.space, c);
    this.requestRender();
    this.events?.viewChanged();
  }

  screenToWorld(x: number, y: number): Pt {
    const c = this.camera();
    const a = this.area();
    return { x: c.cx + (x - a.x - a.w / 2) / c.scale, y: c.cy - (y - a.y - a.h / 2) / c.scale };
  }

  worldToScreen(x: number, y: number): Pt {
    const c = this.camera();
    const a = this.area();
    return { x: (x - c.cx) * c.scale + a.x + a.w / 2, y: -(y - c.cy) * c.scale + a.y + a.h / 2 };
  }

  // -------------------------------------------------------------------------
  // 모형 타일 뷰포트(VPORTS)
  // -------------------------------------------------------------------------

  /** 타일 뷰포트를 쓰는 중(모형, 배치·블록 편집기 아님) */
  private tiled(): DocState['tiles'] {
    const s = this.state;
    return s?.tiles && s.space === MODEL_SPACE && !s.msVp && !s.blockEdit && !this.paperCam ? s.tiles : null;
  }

  /** 타일의 화면 사각형(CSS 픽셀, 왼쪽 위 원점) */
  tileRect(t: Tile): { x: number; y: number; w: number; h: number } {
    return { x: t.ll.x * this.w, y: (1 - t.ur.y) * this.h, w: Math.max(1, (t.ur.x - t.ll.x) * this.w), h: Math.max(1, (t.ur.y - t.ll.y) * this.h) };
  }

  /** 지금 카메라가 그리는 화면 영역(타일이면 활성 타일) */
  private area(): { x: number; y: number; w: number; h: number } {
    const t = this.tiled();
    return t ? this.tileRect(t.list[t.active]!) : { x: 0, y: 0, w: this.w, h: this.h };
  }

  /** 화면 점이 든 타일 번호(타일이 없으면 -1) */
  tileAt(p: Pt): number {
    const t = this.tiled();
    if (!t) return -1;
    return t.list.findIndex((tl) => {
      const r = this.tileRect(tl);
      return p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;
    });
  }

  /** 타일 고르기(-VPORTS 결합): 있으면 타일을 눌러도 활성으로 바꾸지 않고 번호를 넘긴다 */
  tilePick: ((index: number) => void) | null = null;

  /** 지금 카메라가 보는 도면 범위(타일이면 활성 타일) [x0, y0, x1, y1] */
  visibleWorld(): [number, number, number, number] {
    return this.visibleRect();
  }

  /** 다른 타일을 활성으로(카메라를 바꿔 낀다) */
  activateTile(i: number): void {
    const s = this.state;
    const t = this.tiled();
    if (!s || !t || i === t.active || !t.list[i]) return;
    const cur = t.list[t.active]!;
    cur.cam = { ...this.camera() };
    cur.prev = s.prevCameras.get(MODEL_SPACE) ?? [];
    t.active = i;
    const next = t.list[i]!;
    s.prevCameras.set(MODEL_SPACE, next.prev);
    if (next.cam) s.cameras.set(MODEL_SPACE, { ...next.cam });
    else {
      s.cameras.set(MODEL_SPACE, { ...cur.cam });
      this.zoomExtents(false);
    }
    this.requestRender();
    this.events?.viewChanged();
  }

  /** CSS 픽셀 1개의 도면 길이 */
  pixelSize(): number {
    return 1 / this.camera().scale;
  }

  /** 현재 공간의 범위(배치는 용지 포함) */
  spaceBounds(): { minX: number; minY: number; maxX: number; maxY: number } | null {
    const s = this.state;
    if (!s) return null;
    const scene = s.scenes.get(s.space);
    let b = scene?.bounds ?? null;
    if (!s.isModel) {
      const lay = s.layoutFor(s.space);
      if (lay) {
        const p = paperInfo(lay, b);
        b = b
          ? { minX: Math.min(b.minX, p.minX), minY: Math.min(b.minY, p.minY), maxX: Math.max(b.maxX, p.maxX), maxY: Math.max(b.maxY, p.maxY) }
          : { minX: p.minX, minY: p.minY, maxX: p.maxX, maxY: p.maxY };
      }
    }
    return b;
  }

  zoomExtents(remember = true): void {
    const b = this.spaceBounds();
    if (!b) {
      // 뷰포트 안 모형이 비었으면 뷰포트의 뷰를 그대로 둔다
      if (!this.msZoom()) this.setCamera({ cx: 0, cy: 0, scale: 1 }, remember);
      return;
    }
    this.zoomRect(b.minX, b.minY, b.maxX, b.maxY, remember, 0.04);
    this.clearOfCommandLine(b.minY, b.maxX - b.minX, b.maxY - b.minY);
  }

  /**
   * 배치(용지)를 맞춘 뒤 용지 아래가 떠 있는 명령행 밑이면 명령행 위 자리에 다시 맞춘다(746차 — 표제란이 용지 오른쪽 아래라 배치를 열 때마다 가려졌고,
   * 이 앱의 명령행은 옮길 수 없다). 모형은 AutoCAD처럼 보기 전체에 맞춘다. 명령행이 보기의 1/3 넘게 덮는 낮은 화면(눕힌 휴대폰)은 그대로
   */
  private clearOfCommandLine(minY: number, w: number, h: number): void {
    const s = this.state;
    if (!s || s.isModel || this.msZoom()) return;
    const top = this.fitCover?.()?.y0 ?? this.h;
    const c = this.camera();
    if (top < (this.h * 2) / 3 || this.h / 2 - (minY - c.cy) * c.scale <= top) return;
    const k = fitScale(w, h, this.w, top, 0.04);
    if (k) this.setCamera({ cx: c.cx, cy: minY + h / 2 - (this.h - top) / 2 / k, scale: clampScale(k) }, false);
  }

  /**
   * ZOOM 전체: 공간 범위와 도면 한계(lim)를 함께 담게(vpzoom.allRect — 범위 줌과 같은 여백). 한계가 없거나 쓸 수 없으면 범위 줌과 같고,
   * 화면표시가 잠긴 뷰포트의 MSPACE도 범위 줌과 같다(이전과 같다)
   */
  zoomAll(lim: LimitsRect | null): void {
    const r = this.msZoom()?.locked ? null : allRect(this.spaceBounds(), lim);
    if (!r) {
      this.zoomExtents();
      return;
    }
    this.zoomRect(r.minX, r.minY, r.maxX, r.maxY, true, 0.04);
    this.clearOfCommandLine(r.minY, r.maxX - r.minX, r.maxY - r.minY);
  }

  zoomRect(x0: number, y0: number, x1: number, y1: number, remember = true, margin = 0.02): void {
    const m = this.msZoom();
    // 크기 0인 창(점 하나·길이 0인 선·반지름 0인 원·겹친 점 — 379차): 배율을 한도(1e12)까지 올리지 않고 지금 배율 그대로 가운데만 옮긴다(ZOOM 가운데 꼴).
    // 전에는 처음 보기·ZOOM 범위가 1 px = 1e-12 단위로 가 원점에서 먼 점이면 커서 좌표가 움직이지 않았다
    const flat = !(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) > 1e-12 * Math.max(1, Math.abs(x0), Math.abs(y0), Math.abs(x1), Math.abs(y1)));
    if (m && !m.locked) {
      // MSPACE: 창 가운데가 뷰포트 가운데로, 창이 뷰포트를 채운다(이전에는 화면 가운데에 놓여 뷰포트 밖으로 밀렸다)
      this.setViewportView(m.vp, m.paper, flat ? { refX: (x0 + x1) / 2, refY: (y0 + y1) / 2, viewHeight: m.vp.viewHeight } : windowView(m.vp, x0, y0, x1, y1, margin), remember);
      return;
    }
    // 모형·배치(타일이면 활성 타일). 잠긴 뷰포트의 MSPACE면 배치 전체를 화면에 맞춘다(setCamera가 종이 카메라로 옮긴다)
    const ar = this.area();
    const scale = flat ? this.camera().scale : (fitScale(x1 - x0, y1 - y0, ar.w, ar.h, margin) ?? 1);
    this.setCamera({ cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, scale: clampScale(scale) }, remember);
  }

  /** ZOOM 이전: MSPACE면 그 뷰포트의 이전 뷰(잠긴 뷰포트면 배치 화면의 이전), 아니면 이 공간의 이전 화면 */
  zoomPrevious(): boolean {
    const s = this.state;
    if (!s) return false;
    const m = this.msZoom();
    if (s.msVp && m && !m.locked) {
      const v = s.vpPrevViews.get(m.vp.handle)?.pop();
      if (!v) return false;
      this.events?.viewportView?.(m.vp, v);
      this.requestRender();
      this.events?.viewChanged();
      return true;
    }
    if (s.msVp && !m) return false;
    const key = s.msVp ? s.msVp.layout : s.space;
    const list = s.prevCameras.get(key);
    const c = list?.pop();
    if (!c) return false;
    s.cameras.set(key, c);
    this.requestRender();
    this.events?.viewChanged();
    return true;
  }

  /** ZOOM nXP: MSPACE면 뷰포트 가운데를 그대로 두고 도면 공간 단위에 대한 축척을 n으로. 잠긴 뷰포트는 바꾸지 않는다 */
  zoomPaperScale(n: number): 'done' | 'locked' | 'none' {
    const m = this.msZoom();
    if (!this.state?.msVp || !m) return 'none';
    if (m.locked) return 'locked';
    this.setViewportView(m.vp, m.paper, paperScaledView(m.vp, n), true);
    return 'done';
  }

  /**
   * ZOOM n(접미사 없음 — 도움말: 도면 한계에 대한 축척): 뷰 가운데를 그대로 두고 한계 lim이 뷰를 꼭 채우는 배율의 n배.
   * MSPACE(잠기지 않은 뷰포트)면 모형 한계가 그 뷰포트를 채우는 뷰의 n배(뷰포트 가운데 그대로), 잠긴 뷰포트면 배치 전체를 그 배율로.
   * 한계를 쓸 수 없으면 false(부르는 쪽이 nX처럼)
   */
  zoomLimits(n: number, lim: LimitsRect): boolean {
    const m = this.msZoom();
    if (m && !m.locked) {
      const v = limitsView(m.vp, lim, n);
      if (!v) return false;
      this.setViewportView(m.vp, m.paper, v, true);
      return true;
    }
    const ar = this.area();
    const s = limitsScale(lim, ar.w, ar.h, n);
    if (!s) return false;
    const c = this.camera();
    this.setCamera({ cx: c.cx, cy: c.cy, scale: clampScale(s) }, true);
    return true;
  }

  /** ZOOM 중심: 모형 점 (x, y)를 뷰 가운데(MSPACE면 뷰포트 가운데)에, 뷰 높이 height(없으면 지금 높이) */
  zoomCenterAt(x: number, y: number, height?: number): void {
    const m = this.msZoom();
    if (m && !m.locked) {
      this.setViewportView(m.vp, m.paper, { refX: x, refY: y, viewHeight: height && height > 0 ? height : m.vp.viewHeight }, true);
      return;
    }
    const c = this.camera();
    this.setCamera({ cx: x, cy: y, scale: height && height > 0 ? clampScale(this.area().h / height) : c.scale }, true);
  }

  /** MSPACE의 활성 뷰포트(종이 높이·화면표시 잠금). 뷰포트 안이 아니면 null */
  msViewport(): { height: number; locked: boolean } | null {
    const m = this.msZoom();
    return m ? { height: m.vp.height, locked: m.locked } : null;
  }

  /** 지금 뷰 높이(도면 단위 — MSPACE면 그 뷰포트의 뷰 높이) */
  viewHeight(): number {
    const m = this.msZoom();
    if (m && !m.locked) return m.vp.viewHeight;
    return this.area().h / this.camera().scale;
  }

  /** 도면(MSPACE면 모형) 거리 (dx, dy)만큼 뷰를 옮긴다(PAN 두 점) — 배율 그대로 */
  panWorld(dx: number, dy: number): void {
    const m = this.msZoom();
    if (m && !m.locked) {
      const v = viewOf(m.vp);
      this.setViewportView(m.vp, m.paper, { ...v, refX: v.refX - dx, refY: v.refY - dy }, true);
      return;
    }
    const c = this.camera();
    this.setCamera({ cx: c.cx - dx, cy: c.cy - dy, scale: c.scale }, true);
  }

  /** 화면 점(sx, sy)을 고정하고 배율을 f배 */
  zoomAt(sx: number, sy: number, f: number, remember = false): void {
    const c = this.camera();
    const w = this.screenToWorld(sx, sy);
    const scale = clampScale(c.scale * f);
    const a = this.area();
    const cx = w.x - (sx - a.x - a.w / 2) / scale;
    const cy = w.y + (sy - a.y - a.h / 2) / scale;
    this.setCamera({ cx, cy, scale }, remember);
  }

  /** 뷰 가운데를 그대로 두고 f배(ZOOM nX). MSPACE면 뷰포트 가운데(잠긴 뷰포트면 화면 가운데에서 배치 전체) */
  zoomCenter(f: number): void {
    const m = this.msZoom();
    if (m && !m.locked) {
      this.setViewportView(m.vp, m.paper, scaledView(m.vp, f), true);
      return;
    }
    const a = this.area();
    this.zoomAt(a.x + a.w / 2, a.y + a.h / 2, f, true);
  }

  panBy(dx: number, dy: number): void {
    const c = this.camera();
    this.setCamera({ cx: c.cx - dx / c.scale, cy: c.cy + dy / c.scale, scale: c.scale }, false);
  }

  /**
   * 지금 공간의 카메라를 그대로 바꾼다(이전 화면 목록에 남기지 않는다 — 휴대폰 표 셀 편집의 잠깐 확대와 되돌리기, 28차).
   * 뷰포트 안 모형 공간(MSPACE)은 뷰포트의 뷰를 바꾸게 되므로 하지 않고 false
   */
  setViewCamera(c: Camera): boolean {
    const s = this.state;
    if (!s || s.msVp) return false;
    this.setCamera({ cx: c.cx, cy: c.cy, scale: clampScale(c.scale) }, false);
    return true;
  }

  centerOn(x: number, y: number, size?: number): void {
    const c = this.camera();
    let scale = c.scale;
    const a = this.area();
    if (size && size > 0) scale = clampScale(Math.min(a.w, a.h) / (size * 4));
    this.setCamera({ cx: x, cy: y, scale }, true);
  }

  // -------------------------------------------------------------------------
  // 그리기
  // -------------------------------------------------------------------------

  requestRender(): void {
    this.dirty = true;
    if (!this.raf) this.raf = requestAnimationFrame(() => this.frame());
  }

  private frame(): void {
    this.raf = 0;
    if (!this.dirty) return;
    this.dirty = false;
    this.renderGL();
    this.renderOverlay();
  }

  /** 오버레이만 다시 그린다(커서 움직임) */
  requestOverlay(): void {
    if (!this.raf)
      this.raf = requestAnimationFrame(() => {
        this.raf = 0;
        if (this.dirty) {
          this.dirty = false;
          this.renderGL();
        }
        this.renderOverlay();
      });
  }

  private viewXf(c: Camera = this.camera(), a = this.area()): ViewXf {
    const s = c.scale * this.dpr;
    return { A: [s, 0, 0, -s], refX: c.cx, refY: c.cy, tx: (a.x + a.w / 2) * this.dpr, ty: (a.y + a.h / 2) * this.dpr };
  }

  private visibleRect(c: Camera = this.camera(), a = this.area()): [number, number, number, number] {
    const hw = a.w / 2 / c.scale;
    const hh = a.h / 2 / c.scale;
    return [c.cx - hw, c.cy - hh, c.cx + hw, c.cy + hh];
  }

  /** 도면을 여는 동안의 미리 보기(점진 빌드). 있으면 문서 대신 이것을 그린다 */
  private loadPreview: LoadPreview | null = null;

  setLoadPreview(p: LoadPreview | null): void {
    this.loadPreview = p;
    this.requestRender();
  }

  private renderPreview(p: LoadPreview): void {
    const r = this.renderer;
    const bg = this.modelBg;
    r.clear(rgbF(bg));
    const a = { x: 0, y: 0, w: this.w, h: this.h };
    const cam = p.camera(a.w, a.h);
    if (!cam) return;
    const xf = this.viewXf(cam, a);
    const vis = this.visibleRect(cam, a);
    // 조각들은 같은 깊이(그리기 순서)를 쓰므로 깊이를 지우지 않고 겹쳐 그린다
    for (const d of p.drawables(isDark(bg), bg, this.lwDisplay)) {
      r.setStyles(d.styles);
      r.draw(d.gpu, xf, { lwScale: 3.78 * this.dpr, visible: vis, bg: rgbF(bg) });
    }
  }

  /** 지금 장면을 그린다(내보내기에서도 쓴다) */
  renderGL(): void {
    const r = this.renderer;
    const s = this.state;
    this.shownXrefs.clear();
    if (this.loadPreview) {
      this.renderPreview(this.loadPreview);
      return;
    }
    if (!s) {
      r.clear(rgbF(DARK_BG));
      return;
    }
    if (s.isModel && !s.msVp) this.renderModel(s);
    else {
      this.paperCam = true;
      try {
        this.renderLayout(s);
      } finally {
        this.paperCam = false;
      }
    }
  }

  private renderModel(s: DocState): void {
    const r = this.renderer;
    const scene = s.scenes.get(s.space);
    r.clear(rgbF(this.modelBg));
    if (!scene) return;
    const t = this.tiled();
    if (!t) {
      this.drawModelArea(s, this.camera(), this.area(), true);
      return;
    }
    // 타일 뷰포트: 타일마다 잘라 그 카메라로
    const activeCam = this.camera();
    t.list.forEach((tl, i) => {
      const a = this.tileRect(tl);
      const cam = i === t.active ? activeCam : (tl.cam ?? activeCam);
      r.scissor([a.x * this.dpr, a.y * this.dpr, a.w * this.dpr, a.h * this.dpr]);
      r.clearDepth();
      this.drawModelArea(s, cam, a, i === t.active);
    });
    r.scissor(null);
  }

  /** 모형 장면을 화면 영역 a에 카메라 cam으로(외부 참조·세부 장면·편집 덧그림 포함) */
  private drawModelArea(s: DocState, cam: Camera, a: { x: number; y: number; w: number; h: number }, active: boolean): void {
    const r = this.renderer;
    const scene = s.scenes.get(s.space)!;
    const bg = this.modelBg;
    const dark = isDark(bg);
    const xf = this.viewXf(cam, a);
    const vis = this.visibleRect(cam, a);
    const d = this.detail;
    const useDetail = active && !!d && detailShows(d, s, s.space, vis);
    // 외부 참조(밑그림)는 늘 기본 장면의 것: 참조 INSERT는 제 조각이 없어 세부 장면에 담기지 않는다(758차 — 전에는 깊이 확대하면 참조가 통째로 사라졌다)
    const toScreenM = (x: number, y: number): [number, number] => [((x - cam.cx) * cam.scale + a.x + a.w / 2) * this.dpr, (-(y - cam.cy) * cam.scale + a.y + a.h / 2) * this.dpr];
    this.drawXrefs(active ? { key: 'model', vis } : null, scene.source, xf, 3.78 * this.dpr, dark, bg, scene.styleData(s.sceneLayers(s.space), 'model', dark, bg, this.lwDisplay), toScreenM);
    const recolor = this.modelStyleOverride?.(s) ?? null;
    if (useDetail && d) {
      // 깊이 확대: 보이는 영역을 지금 확대에 맞게 다시 나눈 세부 장면
      const sd = d.scene.styleData((k) => s.layers.get(k), dark, bg, this.lwDisplay);
      r.setStyles(recolor ? recolor(sd) : sd);
      r.draw(d.scene.gpu, xf, { lwScale: 3.78 * this.dpr, visible: vis, bg: rgbF(bg) });
    } else {
      const sd = scene.styleData(s.sceneLayers(s.space), 'model', dark, bg, this.lwDisplay);
      r.setStyles(recolor ? recolor(sd) : sd);
      r.draw(scene.gpu, xf, { lwScale: 3.78 * this.dpr, visible: vis, bg: rgbF(bg) });
    }
    this.drawOverlayScene(s.space, xf, 3.78 * this.dpr, dark, bg, undefined, vis);
    // 덧그릴 장면(도면 비교 등)
    if (this.modelExtras) {
      for (const x of this.modelExtras(s)) {
        r.clearDepth();
        r.setStyles(x.styles(dark, bg, this.lwDisplay));
        r.draw(x.gpu, xf, { lwScale: 3.78 * this.dpr, visible: vis, bg: rgbF(bg) });
      }
    }
  }

  /**
   * 모형 공간 기본 장면의 스타일 자료를 바꾸는 함수(도면 비교의 회색 등). null이면 그대로.
   * 받은 배열(항목마다 8칸: r, g, b, a, 선가중치, 보임, …)을 바꿔 돌려준다(사본을 만들어 바꿀 것).
   */
  modelStyleOverride: ((s: DocState) => ((data: Float32Array) => Float32Array) | null) | null = null;
  /** 모형 공간 위에 덧그릴 장면들(도면 비교의 "비교 도면에서만" 객체 등) */
  modelExtras: ((s: DocState) => { gpu: GpuScene; styles: (dark: boolean, bg: number, lwDisplay: boolean) => Float32Array }[]) | null = null;
  /** 배치를 견주는 동안의 그림(797차): 종이에 그린 것과 뷰포트 너머 모형의 색, 그 위에 덧그릴 장면들. 다른 배치를 보고 있으면 null */
  paperLook: ((s: DocState) => { paper: (data: Float32Array) => Float32Array; model: (data: Float32Array) => Float32Array; extras: { gpu: GpuScene; styles: (dark: boolean, bg: number, lwDisplay: boolean) => Float32Array }[] } | null) | null = null;
  /** 선택·그립 위에 덧그릴 화면 표식(파라메트릭 구속 막대·치수 구속 등) */
  extraOverlay: ((g: CanvasRenderingContext2D, W: (x: number, y: number) => Pt, dark: boolean) => void) | null = null;

  /** 배치(용지, 뷰포트, 종이 공간 객체). MSPACE여도 배치를 그린다 */
  private renderLayout(s: DocState): void {
    const r = this.renderer;
    const space = s.displaySpace;
    const scene = s.scenes.get(space);
    r.clear(rgbF(LAYOUT_BG));
    const lay = s.layoutFor(space);
    if (!lay) return;
    const paper = paperInfo(lay, scene?.bounds ?? null);
    const toPx = (x: number, y: number) => {
      const p = this.worldToScreen(x, y);
      return [p.x * this.dpr, p.y * this.dpr] as const;
    };
    const [ax, ay] = toPx(paper.minX, paper.maxY);
    const [bx, by] = toPx(paper.maxX, paper.minY);
    const sh = 5 * this.dpr;
    const quad = (x0: number, y0: number, x1: number, y1: number) => [x0, y0, x1, y0, x1, y1, x0, y0, x1, y1, x0, y1];
    r.screenFill(quad(ax + sh, ay + sh, bx + sh, by + sh), [0, 0, 0, 0.45]);
    r.screenFill(quad(ax, ay, bx, by), [1, 1, 1, 1]);
    const lwScale = (this.camera().scale * this.dpr) / paper.mmPerUnit;
    const look = this.paperLook?.(s) ?? null;
    if (s.scenes.has(MODEL_SPACE)) {
      for (const vp of layoutViewports(s.doc, lay)) {
        const vx = viewportXf(s.doc, vp);
        const vm = this.viewportModel ? this.viewportModel(s, vx) : null;
        if (vm) this.drawViewport(vx, vm, lwScale, look?.model);
      }
    }
    r.scissor(null);
    r.clearDepth();
    if (scene) {
      const paperStyles = scene.styleData(s.sceneLayers(space), 'paper', false, 0xffffff, this.lwDisplay);
      // 종이 공간의 외부 참조(도곽 등)
      this.drawXrefs({ key: 'paper', vis: this.visibleRect() }, scene.source, this.viewXf(), lwScale, false, 0xffffff, paperStyles, (x, y) => [...toPx(x, y)] as [number, number], 1);
      const d = this.layoutDetails.get('');
      if (d && detailShows(d, s, space, this.visibleRect())) {
        const sd = d.scene.styleData((k) => s.layers.get(k), false, 0xffffff, this.lwDisplay);
        r.setStyles(look ? look.paper(sd) : sd);
        r.draw(d.scene.gpu, this.viewXf(), { lwScale, visible: this.visibleRect() });
      } else {
        r.setStyles(look ? look.paper(paperStyles) : paperStyles);
        r.draw(scene.gpu, this.viewXf(), { lwScale, visible: this.visibleRect() });
      }
    }
    this.drawOverlayScene(space, this.viewXf(), lwScale, false, 0xffffff);
    for (const x of look?.extras ?? []) {
      r.clearDepth();
      r.setStyles(x.styles(false, 0xffffff, this.lwDisplay));
      r.draw(x.gpu, this.viewXf(), { lwScale, visible: this.visibleRect(), bg: rgbF(0xffffff) });
    }
  }

  /** 편집 덧그림(기본 장면 위) */
  private drawOverlayScene(space: string, xf: ViewXf, lwScale: number, dark: boolean, bg: number, vpFrozen?: Set<string>, visible?: [number, number, number, number]): void {
    const s = this.state!;
    const ov = s.edits.get(space)?.overlay;
    if (!ov || !ov.entities.length) return;
    const r = this.renderer;
    r.clearDepth();
    r.setStyles(ov.styleData((k) => s.layers.get(k), dark, bg, this.lwDisplay, vpFrozen));
    r.draw(ov.gpu, xf, { lwScale, visible: visible ?? undefined });
  }

  private drawViewport(vx: ViewportXf, vm: ViewportModel, lwScale: number, tint: (data: Float32Array) => Float32Array = (d) => d): void {
    const model = vm.scene;
    const layerIdx = vm.index;
    const r = this.renderer;
    const vp = vx.vp;
    const hw = vp.width / 2;
    const hh = vp.height / 2;
    const a = this.worldToScreen(vp.center.x - hw, vp.center.y + hh);
    const b = this.worldToScreen(vp.center.x + hw, vp.center.y - hh);
    const x0 = Math.max(0, a.x * this.dpr);
    const y0 = Math.max(0, a.y * this.dpr);
    const x1 = Math.min(this.w * this.dpr, b.x * this.dpr);
    const y1 = Math.min(this.h * this.dpr, b.y * this.dpr);
    if (x1 <= x0 || y1 <= y0) return;
    r.scissor([x0, y0, x1 - x0, y1 - y0]);
    r.clearDepth();
    // 다각형·원 뷰포트: 경계 안만(스텐실)
    let within: number[] | null = null;
    if (vx.clip) {
      const tris = screenTris(vx.clip, (x, y) => {
        const q = this.worldToScreen(x, y);
        return [q.x * this.dpr, q.y * this.dpr];
      });
      if (tris.length) r.stencilClip((within = tris));
    }
    const frozen = new Set<number>();
    for (const n of vx.frozen) {
      const i = layerIdx.get(n);
      if (i !== undefined) frozen.add(i);
    }
    r.setStyles(tint(model.styleData(vm.layers, vm.ovKey ? `vp|${vm.ovKey}` : 'vp', false, 0xffffff, this.lwDisplay, frozen.size ? frozen : undefined)));
    const cam = this.camera();
    const ps = cam.scale * this.dpr; // 종이 단위 → 장치 픽셀
    const k = ps * vx.k;
    const c = Math.cos(-vx.twist);
    const sn = Math.sin(-vx.twist);
    // 모형 (dx, dy) → 종이 회전 → 화면(y 아래)
    const A: [number, number, number, number] = [k * c, -k * sn, -k * sn, -k * c];
    const center = this.worldToScreen(vp.center.x, vp.center.y);
    // 보이는 모형 범위(대략): 뷰포트 사각형을 모형으로
    const rad = Math.hypot(hw, hh) / vx.k;
    const xf: ViewXf = { A, refX: vx.refX, refY: vx.refY, tx: center.x * this.dpr, ty: center.y * this.dpr };
    const vis: [number, number, number, number] = [vx.refX - rad, vx.refY - rad, vx.refX + rad, vx.refY + rad];
    // 모형의 외부 참조(뷰포트 안). 다각형 뷰포트에서는 그 경계와 XCLIP이 겹친 곳만
    if (model.source.xrefs?.length) {
      const styles = model.styleData(vm.layers, vm.ovKey ? `vp|${vm.ovKey}` : 'vp', false, 0xffffff, this.lwDisplay, frozen.size ? frozen : undefined);
      const toS = (x: number, y: number): [number, number] => [A[0] * (x - xf.refX) + A[2] * (y - xf.refY) + xf.tx, A[1] * (x - xf.refX) + A[3] * (y - xf.refY) + xf.ty];
      const at = viewportVisible(vx, this.visibleRect());
      if (this.drawXrefs(at && { key: vp.handle, vis: at }, model.source, xf, lwScale, false, 0xffffff, styles, toS, ltFactor(this.state!, vx), vx.frozen, within)) {
        r.setStyles(tint(styles));
      }
    }
    const d = this.layoutDetails.get(vp.handle);
    const seen = d ? viewportVisible(vx, this.visibleRect()) : null;
    if (d && seen && detailShows(d, this.state!, MODEL_SPACE, seen)) {
      const layerOf = (k: string) => vm.layers[layerIdx.get(k) ?? -1] ?? this.state!.layers.get(k);
      r.setStyles(tint(d.scene.styleData(layerOf, false, 0xffffff, this.lwDisplay, vx.frozen.size ? vx.frozen : undefined)));
      r.draw(d.scene.gpu, xf, { lwScale, visible: vis });
    } else r.draw(model.gpu, xf, { lwScale, visible: vis });
    this.drawOverlayScene(MODEL_SPACE, xf, lwScale, false, 0xffffff, vx.frozen, vis);
    if (within) r.stencilClip(null);
  }

  /** 격자선: 너무 촘촘하면 주 격자 배수로 넓힌다(적응 격자) */
  /** 격자(F7)를 켰으면 그 간격(앱이 준다) */
  gridInfo: (() => GridInfo | null) | null = null;

  private drawGrid(g: CanvasRenderingContext2D, grid: GridInfo, dark: boolean): void {
    // 보이는 영역(과 한계)을 UCS 좌표로 바꿔 그 범위의 격자선을 긋는다
    const u = grid.ucs;
    const ar = this.area();
    const corners = [this.screenToWorld(ar.x, ar.y), this.screenToWorld(ar.x + ar.w, ar.y), this.screenToWorld(ar.x + ar.w, ar.y + ar.h), this.screenToWorld(ar.x, ar.y + ar.h)].map((p) => toUcs(u, p));
    let x0 = Math.min(...corners.map((p) => p.x));
    let x1 = Math.max(...corners.map((p) => p.x));
    let y0 = Math.min(...corners.map((p) => p.y));
    let y1 = Math.max(...corners.map((p) => p.y));
    if (grid.limits && isWorld(u)) {
      x0 = Math.max(x0, grid.limits[0]);
      y0 = Math.max(y0, grid.limits[1]);
      x1 = Math.min(x1, grid.limits[2]);
      y1 = Math.min(y1, grid.limits[3]);
      if (x1 <= x0 || y1 <= y0) return;
    }
    const px = this.camera().scale;
    const major = Math.max(1, Math.round(grid.major));
    let sx = grid.x;
    let sy = grid.y;
    for (let i = 0; i < 12 && Math.min(sx, sy) * px < 8; i++) {
      sx *= major > 1 ? major : 2;
      sy *= major > 1 ? major : 2;
    }
    if (Math.min(sx, sy) * px < 4 || (x1 - x0) / sx > 2000 || (y1 - y0) / sy > 2000) return;
    const S = (x: number, y: number) => {
      const w = toWcs(u, { x, y });
      return this.worldToScreen(w.x, w.y);
    };
    const axisAligned = Math.abs(Math.sin(u.angle * 2)) < 1e-9;
    const line = (minor: boolean, horiz: boolean) => {
      g.beginPath();
      const step = horiz ? sy : sx;
      const base = horiz ? grid.baseY : grid.baseX;
      const lo = horiz ? y0 : x0;
      const hi = horiz ? y1 : x1;
      const k0 = Math.ceil((lo - base) / step);
      const k1 = Math.floor((hi - base) / step);
      // 선 번호가 2^52를 넘으면 k++가 늘지 않아 끝나지 않는다(원점에서 먼 아주 촘촘한 격자를 크게 확대 — 379차): 그 격자는 긋지 않는다
      if (!(Math.abs(k0) < 2 ** 52 && Math.abs(k1) < 2 ** 52)) return;
      for (let k = k0; k <= k1; k++) {
        if ((k % major === 0) === minor && major > 1) continue;
        const v = base + k * step;
        const p = horiz ? S(x0, v) : S(v, y0);
        const q = horiz ? S(x1, v) : S(v, y1);
        if (axisAligned) {
          // 화면 화소에 맞춰 선명하게
          if (Math.abs(p.y - q.y) < 0.5) {
            p.y = q.y = Math.round(p.y) + 0.5;
          } else {
            p.x = q.x = Math.round(p.x) + 0.5;
          }
        }
        g.moveTo(p.x, p.y);
        g.lineTo(q.x, q.y);
      }
      g.stroke();
    };
    g.save();
    g.lineWidth = 1;
    g.strokeStyle = dark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.07)';
    line(true, false);
    line(true, true);
    g.strokeStyle = dark ? 'rgba(255,255,255,0.13)' : 'rgba(0,0,0,0.15)';
    line(false, false);
    line(false, true);
    g.restore();
  }

  /** UCS 아이콘 표시(UCSICON) */
  readonly ucsIcon = { on: true, origin: true };

  /** UCS 아이콘: 원점이 화면 안이면 원점에, 아니면 왼쪽 아래 */
  private drawUcsIcon(g: CanvasRenderingContext2D, s: DocState, dark: boolean): void {
    const u = currentUcs(s);
    let o = this.worldToScreen(u.ox, u.oy);
    const pad = 36;
    const ar = this.area();
    if (!this.ucsIcon.origin || o.x < ar.x + pad || o.y < ar.y + pad || o.x > ar.x + ar.w - pad || o.y > ar.y + ar.h - pad) o = { x: ar.x + 28, y: ar.y + ar.h - 28 };
    const c = Math.cos(u.angle);
    const sn = Math.sin(u.angle);
    const L = 30;
    const ax = (dx: number, dy: number) => ({ x: o.x + dx, y: o.y - dy });
    const xe = ax(L * c, L * sn);
    const ye = ax(-L * sn, L * c);
    g.save();
    g.lineWidth = 1.6;
    g.font = canvasUiFont(10);
    g.strokeStyle = g.fillStyle = dark ? 'rgba(240,90,90,0.95)' : 'rgba(190,30,30,0.95)';
    g.beginPath();
    g.moveTo(o.x, o.y);
    g.lineTo(xe.x, xe.y);
    g.stroke();
    g.fillText('X', xe.x + 3 * c - 3, xe.y - 3 * sn + 4);
    g.strokeStyle = g.fillStyle = dark ? 'rgba(90,220,120,0.95)' : 'rgba(20,140,60,0.95)';
    g.beginPath();
    g.moveTo(o.x, o.y);
    g.lineTo(ye.x, ye.y);
    g.stroke();
    g.fillText('Y', ye.x - 3 * sn - 3, ye.y - 3 * c);
    // 표준 좌표계면 원점에 네모
    if (isWorld(u)) {
      g.strokeStyle = dark ? 'rgba(200,200,200,0.8)' : 'rgba(60,60,60,0.8)';
      g.lineWidth = 1;
      g.strokeRect(o.x - 3.5, o.y - 3.5, 7, 7);
    }
    g.restore();
  }

  private renderOverlay(): void {
    const g = this.ctx2d;
    const d = this.dpr;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.ovCanvas.width, this.ovCanvas.height);
    if (this.loadPreview) return;
    g.setTransform(d, 0, 0, d, 0, 0);
    const s = this.state;
    const W = (x: number, y: number) => this.worldToScreen(x, y);
    // 보기 위에 떠 있는 판(명령행·측정 띠 …)의 자리: 글을 그릴 때만 한 번 잰다
    let coverList: Box[] | null = null;
    const covers = (): Box[] => (coverList ??= this.covers?.() ?? []);
    let sheet: ScreenRect | null = null;
    // 배치: 인쇄 가능 영역 점선, MSPACE의 활성 뷰포트 굵은 테두리
    let vpRect: ScreenRect | null = null;
    if (s && s.onLayout) {
      this.paperCam = true;
      const lay = s.layoutFor(s.displaySpace);
      const scene = s.scenes.get(s.displaySpace);
      const m = s.msVp ? this.msInfo(s) : null;
      if (m) {
        const a = W(m.vp.center.x - m.vp.width / 2, m.vp.center.y + m.vp.height / 2);
        const b = W(m.vp.center.x + m.vp.width / 2, m.vp.center.y - m.vp.height / 2);
        g.save();
        g.strokeStyle = 'rgba(40,120,220,0.95)';
        g.lineWidth = 2.5;
        g.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
        g.restore();
        vpRect = [a.x, a.y, b.x - a.x, b.y - a.y];
      }
      if (lay) {
        const p: PaperInfo = paperInfo(lay, scene?.bounds ?? null);
        const [tl, br] = [W(p.minX, p.maxY), W(p.maxX, p.minY)];
        sheet = [tl.x, tl.y, br.x - tl.x, br.y - tl.y];
        if (p.printable) {
          const a = W(p.printable[0], p.printable[3]);
          const b = W(p.printable[2], p.printable[1]);
          g.save();
          g.setLineDash([4, 3]);
          g.strokeStyle = 'rgba(80,80,80,0.6)';
          g.lineWidth = 1;
          g.strokeRect(Math.round(a.x) + 0.5, Math.round(a.y) + 0.5, b.x - a.x, b.y - a.y);
          g.restore();
        }
      }
      this.paperCam = false;
    }
    if (!sheet) {
      this.paintOverlay(g, s ? !s.isModel || !!s.msVp || isDark(this.modelBg) : true, null, vpRect, covers);
      return;
    }
    // 배치의 바탕은 둘이다: 흰 종이와 그 둘레의 어두운 판. 강조 · 십자선 · 고무줄 · 측정 글을 바탕마다 보이는 색으로 그린다(775차 — 전에는 늘 어두운
    // 바탕의 색이라, 종이에서 검게 보이는 객체에 커서를 올리면 흰 강조에 덮여 사라졌다)
    const [x, y, w, h] = sheet;
    for (const on of [true, false]) {
      if (on ? x > this.w || y > this.h || x + w < 0 || y + h < 0 : x <= 0 && y <= 0 && x + w >= this.w && y + h >= this.h) continue;
      g.save();
      g.beginPath();
      if (!on) g.rect(0, 0, this.w, this.h);
      g.rect(x, y, w, h);
      g.clip('evenodd');
      this.paintOverlay(g, !on, { sheet, on }, vpRect, covers);
      g.restore();
    }
  }

  /**
   * 덧그림의 도면 위 것들. dark = 바탕이 어두운지, side = 배치에서 지금 그리는 쪽(종이 위인지 그 둘레인지 — 다른 쪽은 잘려 있다),
   * vpRect = 들어가 있는 뷰포트의 자리
   */
  private paintOverlay(g: CanvasRenderingContext2D, dark: boolean, side: { sheet: ScreenRect; on: boolean } | null, vpRect: ScreenRect | null, covers: () => Box[]): void {
    const s = this.state;
    const o = this.overlay;
    const W = (x: number, y: number) => this.worldToScreen(x, y);
    const drawGeom = (g: CanvasRenderingContext2D, { geom, color, width, dash, fill }: Lit) => {
      if (side && !this.onSide(geom, side)) return;
      g.save();
      if (geom.within) {
        g.beginPath();
        for (let i = 0; i + 1 < geom.within.length; i += 2) {
          const q = W(geom.within[i]!, geom.within[i + 1]!);
          g.lineTo(q.x, q.y);
        }
        g.clip();
      }
      if (geom.tris) {
        g.fillStyle = fill;
        g.beginPath();
        const t = geom.tris;
        for (let i = 0; i + 5 < t.length; i += 6) {
          const p0 = W(t[i]!, t[i + 1]!);
          const p1 = W(t[i + 2]!, t[i + 3]!);
          const p2 = W(t[i + 4]!, t[i + 5]!);
          g.moveTo(p0.x, p0.y);
          g.lineTo(p1.x, p1.y);
          g.lineTo(p2.x, p2.y);
          g.closePath();
        }
        g.fill();
      }
      g.strokeStyle = color;
      g.lineWidth = width;
      if (dash) g.setLineDash(dash);
      g.beginPath();
      // 끝없는 선은 보이는 만큼만(767차)
      const sg = geom.endless ? geom.segs.concat(endlessIn(geom.endless, this.visibleWorld())) : geom.segs;
      for (let i = 0; i + 3 < sg.length; i += 4) {
        const p0 = W(sg[i]!, sg[i + 1]!);
        const p1 = W(sg[i + 2]!, sg[i + 3]!);
        g.moveTo(p0.x, p0.y);
        g.lineTo(p1.x === p0.x && p1.y === p0.y ? p1.x + 0.5 : p1.x, p1.y);
      }
      g.stroke();
      g.restore();
    };
    // 타일 뷰포트: 테두리(활성은 굵게)와, 이후 그림은 활성 타일 안만
    const tiles = this.tiled();
    if (tiles) {
      g.save();
      tiles.list.forEach((t, i) => {
        if (i === tiles.active) return;
        const r = this.tileRect(t);
        g.strokeStyle = dark ? 'rgba(160,170,185,0.55)' : 'rgba(90,90,90,0.55)';
        g.lineWidth = 1;
        g.strokeRect(Math.round(r.x) + 0.5, Math.round(r.y) + 0.5, Math.round(r.w) - 1, Math.round(r.h) - 1);
      });
      const ar = this.area();
      g.strokeStyle = 'rgba(40,120,220,0.95)';
      g.lineWidth = 2;
      g.strokeRect(ar.x + 1, ar.y + 1, ar.w - 2, ar.h - 2);
      g.restore();
      g.save();
      g.beginPath();
      g.rect(ar.x, ar.y, ar.w, ar.h);
      g.clip();
    }
    // 격자
    const gi = s && !s.msVp ? this.gridInfo?.() : null;
    if (gi) this.drawGrid(g, gi, dark);
    if (s && this.ucsIcon.on && !s.blockEdit) this.drawUcsIcon(g, s, dark);
    // MSPACE: 강조·선택·그립은 활성 뷰포트 안만
    if (vpRect) {
      g.save();
      g.beginPath();
      g.rect(...vpRect);
      g.clip();
    }
    const lit: Lit[] = [];
    if (o.hover) lit.push({ geom: o.hover, color: dark ? 'rgba(255,255,255,0.9)' : 'rgba(0,0,0,0.85)', width: 2.2, dash: null, fill: 'rgba(120,170,255,0.25)' });
    // 창·올가미에 걸릴 객체(선택 미리보기)
    for (const geom of o.preview ?? []) lit.push({ geom, color: dark ? 'rgba(255,255,255,0.75)' : 'rgba(0,0,0,0.7)', width: 1.8, dash: null, fill: 'rgba(120,170,255,0.18)' });
    for (const geom of o.selection) lit.push({ geom, color: '#3d8dff', width: 1.6, dash: [6, 4], fill: 'rgba(61,141,255,0.25)' });
    // 고른 표 셀(28차): 객체 선택(점선)과 달리 실선 테두리
    for (const geom of o.cells ?? []) lit.push({ geom, color: '#3d8dff', width: 2.5, dash: null, fill: 'rgba(61,141,255,0.18)' });
    this.drawLit(g, lit, side, drawGeom);
    // 그립: 보통 파랑, 커서가 올라가면 분홍, 핫 그립 빨강(AutoCAD 기본 GRIPCOLOR·GRIPHOVER·GRIPHOT). 크기는 GRIPSIZE
    const gh = gripHalf(this.prefs.gripSize);
    g.save();
    for (const p of o.grips) {
      const q = W(p.x, p.y);
      g.fillStyle = '#2f6fe0';
      g.strokeStyle = '#d8e6ff';
      g.lineWidth = 1;
      g.fillRect(q.x - gh, q.y - gh, gh * 2, gh * 2);
      g.strokeRect(q.x - gh - 0.5, q.y - gh - 0.5, gh * 2 + 1, gh * 2 + 1);
    }
    if (o.hoverGrip) {
      const q = W(o.hoverGrip.x, o.hoverGrip.y);
      g.fillStyle = '#ff7f8f';
      g.strokeStyle = '#ffe0e6';
      g.lineWidth = 1;
      g.fillRect(q.x - gh - 0.5, q.y - gh - 0.5, gh * 2 + 1, gh * 2 + 1);
      g.strokeRect(q.x - gh - 1, q.y - gh - 1, gh * 2 + 2, gh * 2 + 2);
    }
    for (const p of [...(o.hotGrips ?? []), ...(o.hotGrip ? [o.hotGrip] : [])]) {
      const q = W(p.x, p.y);
      g.fillStyle = '#e8453c';
      g.fillRect(q.x - gh - 0.5, q.y - gh - 0.5, gh * 2 + 1, gh * 2 + 1);
    }
    g.restore();
    if (vpRect) g.restore();
    this.extraOverlay?.(g, W, dark);
    // 블록 편집기: 블록 기준점
    const be = s?.blockEdit ? s.doc.blocks.get(s.blockEdit.key) : null;
    if (be) {
      const q = W(be.basePoint.x, be.basePoint.y);
      g.save();
      g.strokeStyle = dark ? 'rgba(255,120,120,0.95)' : 'rgba(200,40,40,0.95)';
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(q.x, q.y);
      g.lineTo(q.x + 28, q.y);
      g.moveTo(q.x, q.y);
      g.lineTo(q.x, q.y - 28);
      g.stroke();
      g.fillStyle = g.strokeStyle;
      g.font = canvasUiFont(11);
      g.fillText(uiText('기준점'), q.x + 4, q.y + 13);
      g.restore();
    }
    // 추적 정렬선과 획득점
    if (o.tracks.length || o.acquired.length) {
      g.save();
      g.strokeStyle = dark ? 'rgba(90,220,140,0.9)' : 'rgba(20,140,70,0.9)';
      g.lineWidth = 1;
      g.setLineDash([3, 4]);
      // 화면 밖까지 이어지게 충분히 먼 점
      const far = (this.width + this.height) * 2 * this.pixelSize();
      for (const t of o.tracks) {
        const a = W(t.from.x, t.from.y);
        const b = W(t.from.x + t.dir.x * far, t.from.y + t.dir.y * far);
        g.beginPath();
        g.moveTo(a.x, a.y);
        g.lineTo(b.x, b.y);
        g.stroke();
      }
      g.setLineDash([]);
      for (const p of o.acquired) {
        const q = W(p.x, p.y);
        g.beginPath();
        g.moveTo(q.x - 5, q.y);
        g.lineTo(q.x + 5, q.y);
        g.moveTo(q.x, q.y - 5);
        g.lineTo(q.x, q.y + 5);
        g.stroke();
      }
      g.restore();
    }
    // 끌고 있는 객체
    for (const geom of o.ghost) drawGeom(g, { geom, color: dark ? 'rgba(255,209,102,0.85)' : 'rgba(194,124,0,0.85)', width: 1, dash: null, fill: dark ? 'rgba(255,209,102,0.18)' : 'rgba(194,124,0,0.15)' });
    // 고무줄·임시 형상
    for (const rb of o.rubber) {
      if (rb.pts.length < 2) continue;
      g.save();
      g.beginPath();
      const p0 = W(rb.pts[0]!, rb.pts[1]!);
      g.moveTo(p0.x, p0.y);
      for (let i = 2; i + 1 < rb.pts.length; i += 2) {
        const p = W(rb.pts[i]!, rb.pts[i + 1]!);
        g.lineTo(p.x, p.y);
      }
      if (rb.closed) g.closePath();
      if (rb.fill) {
        g.fillStyle = 'rgba(80,160,255,0.22)';
        g.fill();
      }
      g.strokeStyle = dark ? '#ffd166' : '#c27c00';
      g.lineWidth = 1.2;
      if (rb.dashed) g.setLineDash([5, 4]);
      g.stroke();
      g.restore();
    }
    // 측정 결과 글: 점 오른쪽 위가 기본, 보기 가장자리에서 잘리거나 떠 있는 판(명령행·측정 띠)에 가리면 비킨다(overlay-place.ts)
    this.labelBoxes = [];
    for (const m of o.marks) {
      const q = W(m.p.x, m.p.y);
      g.save();
      g.strokeStyle = dark ? '#ffd166' : '#c27c00';
      g.beginPath();
      g.moveTo(q.x - 4, q.y - 4);
      g.lineTo(q.x + 4, q.y + 4);
      g.moveTo(q.x - 4, q.y + 4);
      g.lineTo(q.x + 4, q.y - 4);
      g.stroke();
      if (m.text) {
        g.font = '12px ui-monospace, Menlo, monospace';
        g.fillStyle = dark ? '#ffe6a3' : '#7a4c00';
        const text = uiText(m.text);
        const at = placeLabel(q, g.measureText(text).width, LABEL_ASC, LABEL_DESC, this.w, this.h, covers());
        g.fillText(text, at.x, at.y);
        this.labelBoxes.push(at.box);
      }
      g.restore();
    }
    // 선택 창
    if (o.windowRect) {
      const { a, b } = o.windowRect;
      const crossing = b.x < a.x;
      g.save();
      g.fillStyle = crossing ? 'rgba(80,200,120,0.16)' : 'rgba(70,130,255,0.16)';
      g.strokeStyle = crossing ? '#57d68d' : '#5b9bff';
      g.lineWidth = 1;
      if (crossing) g.setLineDash([5, 4]);
      const x = Math.min(a.x, b.x);
      const y = Math.min(a.y, b.y);
      g.fillRect(x, y, Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      g.strokeRect(x + 0.5, y + 0.5, Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      g.restore();
    }
    // 올가미: 윈도우 파랑 실선, 걸침 초록 점선, 울타리 열린 점선
    if (o.lasso && o.lasso.pts.length > 1) {
      const { pts, mode } = o.lasso;
      g.save();
      g.beginPath();
      g.moveTo(pts[0]!.x, pts[0]!.y);
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i]!.x, pts[i]!.y);
      if (mode !== 'fence') {
        g.closePath();
        g.fillStyle = mode === 'crossing' ? 'rgba(80,200,120,0.16)' : 'rgba(70,130,255,0.16)';
        g.fill();
      }
      g.strokeStyle = mode === 'crossing' ? '#57d68d' : mode === 'window' ? '#5b9bff' : '#ffb347';
      g.lineWidth = 1;
      if (mode !== 'window') g.setLineDash([5, 4]);
      g.stroke();
      g.restore();
    }
    // 스냅 표지(AUTOSNAP 표식기, 크기는 OPTIONS의 AutoSnap 표식기 크기)
    if (o.snap && showSnapMarker(this.prefs.autosnap)) drawSnap(g, W(o.snap.p.x, o.snap.p.y), o.snap.kind, snapMarkerRadius(this.prefs.markerSize), !!o.snap.deferred);
    // 판들이 남긴 그림. 뒤의 것이 위에 놓인다
    const drawn = [o.ground, o.rooms, o.plan, o.points, o.runs, o.symbols, o.parking, o.stairs, o.sewer, o.rebar, o.frame, o.steel, o.walls, o.slabs, o.roofs, o.paves, o.coats, o.elevs, o.tiles, o.ceils, o.circuits, o.lights, o.covers, o.bim, o.bill, o.billdiff, o.changes, o.quick];
    if (drawn.some(Boolean)) {
      const ar = this.area();
      const over = covers();
      const q: QuickPaint = { g, W, dark, area: { x0: ar.x, y0: ar.y, x1: ar.x + ar.w, y1: ar.y + ar.h }, avoid: [...over, ...this.crossBoxes(o)], covers: over, cursor: o.cursor };
      for (const paint of drawn) paint?.(q);
    }
    // 십자선(길이는 CURSORSIZE)
    if (o.cursor && o.crosshair) {
      const c = o.cursor;
      g.save();
      g.strokeStyle = dark ? 'rgba(255,255,255,0.85)' : 'rgba(0,0,0,0.85)';
      g.lineWidth = 1;
      const x = Math.round(c.x) + 0.5;
      const y = Math.round(c.y) + 0.5;
      const L = crosshairArm(this.prefs.cursorSize, this.w, this.h);
      g.beginPath();
      g.moveTo(x - L, y);
      g.lineTo(x - o.pickbox, y);
      g.moveTo(x + o.pickbox, y);
      g.lineTo(x + L, y);
      g.moveTo(x, y - L);
      g.lineTo(x, y - o.pickbox);
      g.moveTo(x, y + o.pickbox);
      g.lineTo(x, y + L);
      g.stroke();
      g.strokeRect(x - o.pickbox, y - o.pickbox, o.pickbox * 2, o.pickbox * 2);
      // 정밀 조준: 손가락 위 십자선을 고리로 두른다(흰 테두리로 어느 바탕에서도 보이게)
      if (o.aim) {
        g.beginPath();
        g.arc(x, y, 18, 0, Math.PI * 2);
        g.lineWidth = 4;
        g.strokeStyle = dark ? 'rgba(0,0,0,0.55)' : 'rgba(255,255,255,0.8)';
        g.stroke();
        g.lineWidth = 1.5;
        g.strokeStyle = '#ffb347';
        g.stroke();
      }
      g.restore();
    }
    this.tipBox = null;
    if (o.dynFields?.length && o.cursor) this.drawDynFields(g, o.cursor, o.tip ?? '', o.dynFields, covers());
    else if ((o.tip || o.dynInput) && o.cursor) {
      g.save();
      g.font = '11.5px ui-monospace, Menlo, monospace';
      // 커서 옆 프롬프트: <기본값>·따옴표 안 도면 이름은 옮기지 않는다(104차)
      const tip = uiTextGuarded(o.tip ?? '');
      const typed = o.dynInput ? `${o.dynInput}▏` : '';
      const tw = Math.max(tip ? g.measureText(tip).width : 0, typed ? g.measureText(typed).width + 8 : 0);
      const hgt = (tip ? 20 : 0) + (typed ? 22 : 0);
      // 커서 오른쪽 아래(정밀 조준이면 십자선 위 — 아래에는 손가락이 있다), 떠 있는 판과 겹치면 뒤집은 빈자리(overlay-place.ts)
      const at = placeTip(o.cursor, tw + 12, hgt, o.aim, this.w, this.h, covers(), 2);
      const { x, y } = at;
      this.tipBox = at.box;
      if (tip) {
        g.fillStyle = 'rgba(37,44,54,0.95)';
        g.strokeStyle = '#5b6a7e';
        g.fillRect(x, y, tw + 12, 20);
        g.strokeRect(x + 0.5, y + 0.5, tw + 11, 19);
        g.fillStyle = '#e8ebf0';
        g.fillText(tip, x + 6, y + 14);
      }
      if (typed) {
        // 입력 칸(동적 입력)
        const yy = y + (tip ? 22 : 0);
        g.fillStyle = 'rgba(20,24,30,0.96)';
        g.strokeStyle = '#4c9bff';
        g.fillRect(x, yy, tw + 12, 20);
        g.strokeRect(x + 0.5, yy + 0.5, tw + 11, 19);
        g.fillStyle = '#ffffff';
        g.fillText(typed, x + 6, yy + 14);
      }
      g.restore();
    }
    if (tiles) g.restore();
  }

  /** 강조를 그려 둔 그림(배치의 종이 위와 그 둘레가 따로). canvas가 null이면 아직 한 번만 그은 것 */
  private readonly litKept = new Map<boolean, { key: string; items: readonly Lit[]; canvas: HTMLCanvasElement | null }>();

  /**
   * 강조 · 미리보기 · 고른 것을 긋는다. 커서를 움직일 때마다 덧그림을 모두 다시 그리므로, 평면도를 통째로 넣은 블록을 강조하는 동안에는 움직일 때마다
   * 수만 선분을 그었다. 이제 같은 화면에서 같은 것을 거듭 그으면 그려 둔 그림을 얹는다(776차). 화면이나 강조할 것이 바뀐 첫 그리기는 바로 긋는다:
   * 확대하고 옮기는 동안에는 그려 둘 까닭이 없다
   */
  private drawLit(g: CanvasRenderingContext2D, items: readonly Lit[], side: { sheet: ScreenRect; on: boolean } | null, draw: (g: CanvasRenderingContext2D, item: Lit) => void): void {
    const on = !!side?.on;
    // 종이와 둘레를 나누지 않으면 종이 위의 그림은 쓸 일이 없다
    if (!side) this.litKept.delete(true);
    if (items.reduce((n, { geom }) => n + geom.segs.length / 4 + (geom.tris?.length ?? 0) / 6, 0) <= LIT_MANY) {
      this.litKept.delete(on);
      for (const x of items) draw(g, x);
      return;
    }
    // 화면에 놓는 셈은 세 점이 정한다. 끝없는 선은 보이는 네모까지, 배치의 한쪽은 종이의 자리까지
    const at = [[0, 0], [1e6, 0], [0, 1e6]].map(([x, y]) => this.worldToScreen(x!, y!)).flatMap((p) => [p.x, p.y]);
    const { width, height } = this.ovCanvas;
    const key = [...at, ...this.visibleWorld(), ...(side?.sheet ?? []), width, height, this.dpr].join();
    let k = this.litKept.get(on);
    if (k?.key !== key || k.items.length !== items.length || items.some((x, i) => x.geom !== k!.items[i]!.geom || x.color !== k!.items[i]!.color)) {
      this.litKept.set(on, { key, items, canvas: null });
      k = undefined;
    }
    if (k && !k.canvas) {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const c = canvas.getContext('2d');
      if (c) {
        c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        for (const x of items) draw(c, x);
        k.canvas = canvas;
      }
    }
    if (!k?.canvas) {
      for (const x of items) draw(g, x);
      return;
    }
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(k.canvas, 0, 0);
    g.restore();
  }

  /** 십자선의 두 팔과 고르기 상자, 정밀 조준의 고리가 차지하는 자리 */
  private crossBoxes({ cursor: c, crosshair, pickbox, aim }: OverlayState): Box[] {
    if (!c) return [];
    const r = (aim ? 20 : pickbox) + 2;
    const out: Box[] = [{ x0: c.x - r, y0: c.y - r, x1: c.x + r, y1: c.y + r }];
    if (crosshair) {
      const L = crosshairArm(this.prefs.cursorSize, this.w, this.h);
      out.push({ x0: c.x - L, y0: c.y - 2, x1: c.x + L, y1: c.y + 2 }, { x0: c.x - 2, y0: c.y - L, x1: c.x + 2, y1: c.y + L });
    }
    return out;
  }

  /** 그림이 배치의 종이 위(on) 또는 그 둘레에 걸치는지: 한쪽에만 있는 큰 그림을 두 번 긋지 않게 */
  private onSide(geom: OverlayGeom, { sheet: [x, y, w, h], on }: { sheet: ScreenRect; on: boolean }): boolean {
    if (geom.endless) return true;
    let b = drawnBox.get(geom);
    if (!b) {
      b = [Infinity, Infinity, -Infinity, -Infinity];
      for (const l of [geom.segs, geom.tris ?? []])
        for (let i = 0; i + 1 < l.length; i += 2) {
          b[0] = Math.min(b[0], l[i]!);
          b[1] = Math.min(b[1], l[i + 1]!);
          b[2] = Math.max(b[2], l[i]!);
          b[3] = Math.max(b[3], l[i + 1]!);
        }
      drawnBox.set(geom, b);
    }
    const at = [this.worldToScreen(b[0], b[1]), this.worldToScreen(b[2], b[1]), this.worldToScreen(b[2], b[3]), this.worldToScreen(b[0], b[3])];
    // 선의 굵기만큼 넉넉히. 수가 아니면 그린다
    return on ? !(at.every((q) => q.x < x - 4) || at.every((q) => q.x > x + w + 4) || at.every((q) => q.y < y - 4) || at.every((q) => q.y > y + h + 4)) : !at.every((q) => q.x > x + 4 && q.x < x + w - 4 && q.y > y + 4 && q.y < y + h - 4);
  }

  /** 동적 입력: 커서 옆 문구 아래에 칸 두 개(지금 칸 파란 테두리, 잠긴 칸 자물쇠) */
  private drawDynFields(g: CanvasRenderingContext2D, c: Pt, tip: string, fields: { text: string; locked: boolean; active: boolean }[], covers: readonly Box[]): void {
    g.save();
    g.font = '11.5px ui-monospace, Menlo, monospace';
    tip = uiTextGuarded(tip);
    const lock = 11;
    const widths = fields.map((f) => Math.max(46, g.measureText(f.text + (f.active ? '▏' : '')).width + 12 + (f.locked ? lock : 0)));
    const total = widths.reduce((a, b) => a + b, 0) + (fields.length - 1) * 4;
    const tw = tip ? g.measureText(tip).width + 12 : 0;
    const boxW = Math.max(total, tw);
    const hgt = (tip ? 22 : 0) + 20;
    // 커서 오른쪽 아래(정밀 조준이면 십자선 위 — 아래에는 손가락이 있다), 떠 있는 판과 겹치면 뒤집은 빈자리(overlay-place.ts)
    const at = placeTip(c, boxW, hgt, this.overlay.aim, this.w, this.h, covers, 4);
    this.tipBox = at.box;
    const x = at.x;
    let y = at.y;
    if (tip) {
      g.fillStyle = 'rgba(37,44,54,0.95)';
      g.strokeStyle = '#5b6a7e';
      g.fillRect(x, y, tw, 20);
      g.strokeRect(x + 0.5, y + 0.5, tw - 1, 19);
      g.fillStyle = '#e8ebf0';
      g.fillText(tip, x + 6, y + 14);
      y += 22;
    }
    let fx = x;
    fields.forEach((f, i) => {
      const w = widths[i]!;
      g.fillStyle = f.active ? 'rgba(20,24,30,0.96)' : 'rgba(37,44,54,0.92)';
      g.strokeStyle = f.active ? '#4c9bff' : '#5b6a7e';
      g.lineWidth = 1;
      g.fillRect(fx, y, w, 20);
      g.strokeRect(fx + 0.5, y + 0.5, w - 1, 19);
      g.fillStyle = f.active ? '#ffffff' : '#c9d1dc';
      g.fillText(f.text + (f.active ? '▏' : ''), fx + 6, y + 14);
      if (f.locked) {
        // 자물쇠
        const lx = fx + w - lock - 2;
        g.strokeStyle = '#ffd166';
        g.beginPath();
        g.arc(lx + 4, y + 8, 2.6, Math.PI, 0);
        g.stroke();
        g.fillStyle = '#ffd166';
        g.fillRect(lx + 0.5, y + 8, 7, 6);
      }
      fx += w + 4;
    });
    g.restore();
  }

  // -------------------------------------------------------------------------
  // 입력
  // -------------------------------------------------------------------------

  private local(ev: { clientX: number; clientY: number }): Pt {
    const r = this.el.getBoundingClientRect();
    return { x: ev.clientX - r.left, y: ev.clientY - r.top };
  }

  /** 시간에 민감한 오른쪽 클릭(SHORTCUTMENU 16): 누른 시간과, 누른 채 온 contextmenu */
  private readonly rightClick = new RightClickTimer();
  private rightPending: { world: Pt; screen: Pt; ev: MouseEvent; timer: number } | null = null;

  /** 기다리던 오른쪽 클릭을 누른 시간과 함께 넘긴다 */
  private flushRight(held: number): void {
    const pc = this.rightPending;
    if (!pc) return;
    clearTimeout(pc.timer);
    this.rightPending = null;
    this.events?.context(pc.world, pc.screen, pc.ev, held);
  }

  /** 오른쪽 버튼 끌어 놓기(고른 객체 위에서 누른 오른쪽 버튼 — dragmove.ts) */
  private readonly rightDrag = new RightDragGesture();

  /** 오른쪽 클릭(contextmenu)을 앱에 넘긴다: 시간에 민감한 오른쪽 클릭이면 누른 시간과 함께 */
  private sendContext(ev: MouseEvent): void {
    const p = this.local(ev);
    const w = this.screenToWorld(p.x, p.y);
    const dur = timedRightClick(this.prefs);
    if (dur === null) {
      this.events?.context(w, p, ev);
      return;
    }
    const r = this.rightClick.context(performance.now());
    if (r !== 'wait') {
      this.events?.context(w, p, ev, r);
      return;
    }
    // 누른 채 왔다(macOS·Linux): 떼면 그 시간으로, 기준 시간이 지나도록 누르고 있으면 메뉴로
    if (this.rightPending) clearTimeout(this.rightPending.timer);
    this.rightPending = {
      world: w,
      screen: p,
      ev,
      timer: window.setTimeout(() => {
        if (this.rightClick.timeout()) this.flushRight(dur);
      }, dur),
    };
  }

  private bindInput(): void {
    const el = this.el;
    el.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      // 길게 눌러 조준하는 동안(안드로이드는 길게 누르면 메뉴를 보낸다) 메뉴를 띄우지 않는다
      if (this.aim || (this.holdMenu && this.touches.size)) return;
      // 손가락을 누른 채 온 메뉴(안드로이드 길게 누르기 — 29차): 그 손가락을 떼는 것은 누르기로 치지 않는다(떼며 누른 것이 막 띄운 메뉴를 닫았다)
      if (this.touches.size && this.leftDown && !this.leftDown.dragging) {
        this.leftDown = null;
        clearTimeout(this.aimTimer);
      }
      // 고른 객체 위에서 누른 오른쪽 버튼: 끌었는지 볼 때까지 미루고, 끌어 놓은 것이면 버린다
      if (this.rightDrag.context(performance.now(), () => this.sendContext(ev)) !== 'pass') return;
      this.sendContext(ev);
    });
    // 751차: 길게 눌러 메뉴를 연 손가락을 떼면 브라우저가 그 자리에 click을 만든다 — 손가락 밑에 뜬 항목(「왼쪽에 열 삽입」)이 눌렸다. 그 click을 막는다
    el.addEventListener(
      'touchend',
      (ev) => {
        if (this.holdMenu && ev.cancelable) ev.preventDefault();
      },
      { passive: false },
    );
    window.addEventListener('pointerup', (ev) => {
      if (ev.button !== 2) return;
      const held = this.rightClick.up(performance.now());
      if (held !== null) this.flushRight(held);
    });
    el.addEventListener(
      'wheel',
      (ev) => {
        ev.preventDefault();
        if (!this.state) return;
        const p = this.local(ev);
        let dy = ev.deltaY;
        if (ev.deltaMode === 1) dy *= 32;
        else if (ev.deltaMode === 2) dy *= 300;
        // 트랙패드 핀치(ctrlKey)는 세밀하게, 마우스 휠은 ZOOMFACTOR만큼(기본 60에서 한 칸에 1.25배)
        const f = wheelZoom(dy, this.prefs.zoomFactor, ev.ctrlKey);
        // 타일 뷰포트: 커서 아래 타일을 활성으로
        const ti = this.tileAt(p);
        if (ti >= 0) this.activateTile(ti);
        this.zoomAt(p.x, p.y, f);
      },
      { passive: false },
    );
    el.addEventListener('pointerdown', (ev) => {
      if (ev.button === 2) this.rightClick.down(performance.now());
      if (!this.state) return;
      const p = this.local(ev);
      if (ev.pointerType === 'touch') {
        // 마우스·펜으로 누르고 있는 동안 닿은 손가락(손바닥 — 391차)은 무시한다: 전에는 그 누름을 손가락 것으로 덮어 마우스를 떼도 끌기 끝이 오지 않았다
        if (this.pointerHeld()) return;
        this.touches.set(ev.pointerId, p);
        el.setPointerCapture(ev.pointerId);
        if (this.touches.size === 2) {
          this.cancelAim();
          this.leftDown = null;
          this.startPinch();
        } else if (this.touches.size === 1) {
          this.leftDown = { x: p.x, y: p.y, dragging: false };
          this.holdMenu = false;
          // 타일 뷰포트(243차): 마우스 누르기처럼 손가락이 닿은 타일을 본다(다른 타일이면 활성으로만 — 조준하지 않는다)
          this.touchTile = this.touchTileAt(p);
          if (this.touchTile === null) this.armAim(ev);
        }
        return;
      }
      // 손가락 누름(조준·끌어 화면 이동·확대) 중 마우스·펜을 누르면 손가락 누름을 버리고 마우스·펜으로(391차 — 손바닥을 댄 채 펜을 쓴다)
      if (this.touches.size) this.dropTouches();
      // 타일 뷰포트: 다른 타일을 누르면 그 타일을 활성으로만(왼쪽 클릭은 고르기 없이 끝)
      const ti = this.tileAt(p);
      const tl = this.tiled();
      if (tl && this.tilePick && ev.button === 0) {
        this.tilePick(ti);
        return;
      }
      if (tl && ti >= 0 && ti !== tl.active) {
        this.activateTile(ti);
        this.el.classList.add('cursor-none');
        if (ev.button === 0 && !ev.altKey && !this.spaceHeld) return;
      }
      if (ev.button === 1 || (ev.button === 0 && ev.altKey) || (ev.button === 0 && this.spaceHeld)) {
        ev.preventDefault();
        const now = performance.now();
        if (ev.button === 1 && now - this.lastMiddle < 350) {
          if (this.onZoomExtents) this.onZoomExtents();
          else this.zoomExtents();
          this.lastMiddle = 0;
          return;
        }
        if (ev.button === 1) this.lastMiddle = now;
        this.panning = { x: p.x, y: p.y, cam: { ...this.camera() } };
        el.setPointerCapture(ev.pointerId);
        el.classList.add('cursor-grab');
        return;
      }
      if (ev.button === 0) {
        this.leftDown = { x: p.x, y: p.y, dragging: false };
        el.setPointerCapture(ev.pointerId);
        this.events?.down(this.screenToWorld(p.x, p.y), p, ev);
      }
      // 오른쪽 버튼(마우스·펜): 고른 객체 위면 끌어 놓기를 지켜본다(손가락은 길게 누르기가 정밀 조준이라 하지 않는다)
      if (ev.button === 2) {
        this.rightDrag.cancel();
        if (this.events?.rightDown?.(this.screenToWorld(p.x, p.y), p, ev)) {
          this.rightDrag.down(p);
          el.setPointerCapture(ev.pointerId);
        }
      }
    });
    el.addEventListener('pointermove', (ev) => {
      if (!this.state) return;
      const p = this.local(ev);
      if (ev.pointerType === 'touch') {
        // 마우스·펜 누름 중 무시한 손가락(391차)
        if (!this.touches.has(ev.pointerId) && this.pointerHeld()) return;
        if (this.touches.has(ev.pointerId)) this.touches.set(ev.pointerId, p);
        // 정밀 조준: 화면을 옮기지 않고 손가락 위 십자선을 옮긴다
        if (this.aim && this.aim.id === ev.pointerId) {
          this.aimMove(p, ev);
          return;
        }
        if (this.pinch && this.touches.size >= 2) {
          this.movePinch();
          return;
        }
        if (this.leftDown && this.touches.size === 1) {
          const dx = p.x - this.leftDown.x;
          const dy = p.y - this.leftDown.y;
          if (this.leftDown.dragging || Math.hypot(dx, dy) > 8) {
            // 한 손가락 끌기 = 화면 이동
            if (!this.leftDown.dragging) this.panning = { x: this.leftDown.x, y: this.leftDown.y, cam: { ...this.camera() } };
            this.leftDown.dragging = true;
            clearTimeout(this.aimTimer);
          }
        }
      }
      // 손가락 누름 중 마우스·펜 움직임은 손가락의 화면 이동·조준을 건드리지 않는다(391차 — 전에는 손가락으로 옮기던 화면이 마우스 자리로 튀고
      // 조준 십자선이 마우스로 옮겨 갔다)
      if (ev.pointerType !== 'touch' && this.touches.size) return;
      if (this.panning) {
        const c = this.panning.cam;
        this.setCamera({ cx: c.cx - (p.x - this.panning.x) / c.scale, cy: c.cy + (p.y - this.panning.y) / c.scale, scale: c.scale }, false);
        return;
      }
      if (this.rightDrag.active && ev.pointerType !== 'touch') {
        const a = this.rightDrag.move(p);
        if (a) this.events?.rightDrag?.(a, p, 'move', ev);
      }
      // 타일 뷰포트: 활성이 아닌 타일 위에서는 보통 화살표 커서
      const tl = this.tiled();
      if (tl) this.el.classList.toggle('cursor-none', this.tileAt(p) === tl.active);
      const world = this.screenToWorld(p.x, p.y);
      if (this.leftDown && ev.pointerType !== 'touch') {
        const dx = p.x - this.leftDown.x;
        const dy = p.y - this.leftDown.y;
        if (!this.leftDown.dragging && Math.hypot(dx, dy) > 5) this.leftDown.dragging = true;
        if (this.leftDown.dragging) {
          this.events?.drag(this.leftDown, p, false, ev);
        }
      }
      this.events?.move(world, p, ev);
    });
    // 취소된 포인터(브라우저 몸짓 등)는 누르기로 치지 않는다
    const up = (ev: PointerEvent, cancel: boolean) => {
      const p = this.local(ev);
      if (ev.pointerType === 'touch') {
        // 무시하거나 버린 손가락을 떼는 것은 아무것도 아니다(391차 — 전에는 마우스 누름을 지우고 그 자리 누르기를 보냈다)
        if (!this.touches.has(ev.pointerId)) return;
        clearTimeout(this.aimTimer);
        if (this.aim && this.aim.id === ev.pointerId) {
          this.finishAim(p, ev, cancel);
          return;
        }
        const k = [...this.touches.keys()].indexOf(ev.pointerId);
        this.touches.delete(ev.pointerId);
        // 확대 짝(앞 두 손가락)의 하나를 떼거나 취소해 둘 이상 남으면(244차 — 세 손가락 → 두 손가락): 남은 두 손가락·지금 카메라로
        // 확대 기준을 다시 잡는다(옛 짝의 거리·가운데로 셈하면 다음 이동에서 화면이 튄다). 짝 밖 손가락을 떼면 그대로
        if (this.touches.size < 2) this.pinch = null;
        else if (this.pinch && k >= 0 && k < 2) this.startPinch();
        if (this.panning && this.touches.size === 0) {
          this.panning = null;
          this.leftDown = null;
          this.events?.viewChanged();
          return;
        }
        if (this.leftDown && !this.leftDown.dragging && this.touches.size === 0) {
          this.leftDown = null;
          // 타일 고르기 중이면 그 번호, 다른 타일을 활성으로 바꾼 톡은 누르기가 아니다(마우스 왼쪽 누르기와 같음)
          const tt = this.touchTile;
          if (!cancel && typeof tt === 'number') this.tilePick?.(tt);
          else if (!cancel && tt === null) this.events?.click(this.screenToWorld(p.x, p.y), p, ev);
        }
        if (this.touches.size === 0) this.leftDown = null;
        return;
      }
      // 오른쪽 버튼 끌어 놓기: 끌었으면 놓은 자리를 알리고(앱이 메뉴), 아니면 미뤄 둔 오른쪽 클릭을 보낸다
      if (ev.button === 2 && this.rightDrag.active) {
        if (cancel) {
          this.rightDrag.cancel();
          this.events?.rightDrag?.(p, p, 'cancel', ev);
          return;
        }
        const r = this.rightDrag.up(performance.now());
        if (r && 'drop' in r) this.events?.rightDrag?.(r.drop, p, 'drop', ev);
        return;
      }
      if (this.panning) {
        this.panning = null;
        this.el.classList.remove('cursor-grab');
        this.events?.viewChanged();
        return;
      }
      if (this.leftDown && ev.button === 0) {
        const ld = this.leftDown;
        this.leftDown = null;
        if (ld.dragging) this.events?.drag(ld, p, true, ev);
        else if (!cancel) this.events?.click(this.screenToWorld(p.x, p.y), p, ev);
      }
    };
    el.addEventListener('pointerup', (ev) => up(ev, false));
    el.addEventListener('pointercancel', (ev) => up(ev, true));
    el.addEventListener('dblclick', (ev) => {
      const p = this.local(ev);
      const tl = this.tiled();
      if (tl && this.tileAt(p) !== tl.active) return;
      this.events?.dblclick(this.screenToWorld(p.x, p.y), p, ev);
    });
    el.addEventListener('pointerleave', () => {
      this.overlay.cursor = null;
      this.events?.leave();
      this.requestOverlay();
    });
    el.addEventListener('auxclick', (ev) => {
      if (ev.button === 1) ev.preventDefault();
    });
    window.addEventListener('keydown', (ev) => {
      if (ev.code === 'Space' && !isTyping(ev)) this.spaceHeld = true;
    });
    window.addEventListener('keyup', (ev) => {
      if (ev.code === 'Space') this.spaceHeld = false;
    });
    // 스페이스를 누른 채 창을 떠나면 keyup이 오지 않는다(384차): 남으면 그 뒤 모든 왼쪽 누름이 화면 이동이 되어 고르기·점 찍기를 못 했다.
    // 뒤로·앞으로 가기로 이 쪽을 떠날 때(pagehide — 387차: 쪽을 멈춰 두었다 그대로 되살린다)도 같이 푼다
    for (const type of ['blur', 'pagehide'])
      window.addEventListener(type, () => {
        this.spaceHeld = false;
      });
  }

  private spaceHeld = false;

  /** 한 손가락을 눌렀을 때: 움직이지 않고 AIM_HOLD_MS 동안 누르고 있으면 정밀 조준, 조준하지 않는 때면 MENU_HOLD_MS에 바로 가기 메뉴 */
  private armAim(down: PointerEvent): void {
    clearTimeout(this.aimTimer);
    const id = down.pointerId;
    // 751차: 조준하지 않는 때(편집 화면의 명령 밖)는 길게 누르기가 오른쪽 클릭 — 고른 셀·객체의 바로 가기 메뉴다. 안드로이드는 브라우저가 contextmenu를 보내 그렇게 됐지만
    // iOS Safari는 보내지 않아 메뉴를 열 길이 없었다. 먼저 온 contextmenu는 이 시계를 끈다
    const aims = !!this.aimEnabled?.();
    this.aimTimer = window.setTimeout(() => {
      const ld = this.leftDown;
      const p = this.touches.get(id);
      if (!ld || ld.dragging || this.touches.size !== 1 || !p || this.pinch || (!aims && this.aimEnabled?.())) return;
      // 짧은 떨림으로 조준·메뉴가 시작됐음을 알린다(지원하는 기기만)
      try {
        navigator.vibrate?.(12);
      } catch {
        /* 진동을 막은 브라우저 */
      }
      if (!aims) {
        // 그 손가락을 떼는 것은 누르기로 치지 않고, 뒤늦게 온 contextmenu로 메뉴를 다시 열지 않는다
        this.leftDown = null;
        this.holdMenu = true;
        this.sendContext(down);
        return;
      }
      this.aim = { id };
      this.overlay.aim = true;
      this.aimMove(p, down);
    }, aims ? AIM_HOLD_MS : MENU_HOLD_MS);
  }

  /**
   * 손가락 자리의 십자선: 손가락 위, 떠 있는 판(명령행·측정 띠·시트) 밑이면 조준창 + 표식기 반지름만큼 비킨다(aim.ts — 26차).
   * 그래서 조준창 안에서 잡힌 스냅 점의 표식기도 판 밖에 보인다. 스냅은 그대로 이 자리에서 찾는다
   */
  private aimAt(p: Pt): Pt {
    const covers = this.covers?.() ?? [];
    return aimPoint(p, covers, { w: this.w, h: this.h }, aimCoverGap(this.prefs.aperture, snapMarkerRadius(this.prefs.markerSize)));
  }

  /** 십자선을 손가락 위로 옮기고 앱에 커서 이동으로 알린다(스냅·툴팁 미리보기) */
  private aimMove(p: Pt, ev: PointerEvent): void {
    const a = this.aimAt(p);
    this.events?.move(this.screenToWorld(a.x, a.y), a, ev);
    this.requestOverlay();
  }

  /** 조준 중인 손가락을 떼면 십자선 자리(판을 비킨 자리)를 누른 것으로 친다(취소면 그냥 끝낸다) */
  private finishAim(p: Pt, ev: PointerEvent, cancel: boolean): void {
    const a = this.aimAt(p);
    this.aim = null;
    this.touches.delete(ev.pointerId);
    this.leftDown = null;
    this.pinch = null;
    if (!cancel) {
      this.aimRelease = true;
      try {
        this.events?.click(this.screenToWorld(a.x, a.y), a, ev);
      } finally {
        this.aimRelease = false;
      }
    }
    this.overlay.aim = false;
    this.overlay.cursor = null;
    this.requestOverlay();
  }

  /** 마우스·펜이 누름(왼쪽 누름·가운데·Alt·스페이스 끌어 화면 이동)을 쥐고 있는지 — 손가락이 쥔 동안은 touches가 있다(391차) */
  private pointerHeld(): boolean {
    return !this.touches.size && !!(this.leftDown || this.panning);
  }

  /** 손가락 누름을 모두 버린다(마우스·펜을 누른 때 — 391차): 조준·확대·끌어 화면 이동을 끝내고, 그 손가락의 뒤 사건은 무시된다 */
  private dropTouches(): void {
    this.cancelAim();
    this.touches.clear();
    this.pinch = null;
    this.leftDown = null;
    if (this.panning) {
      this.panning = null;
      this.events?.viewChanged();
    }
  }

  /**
   * 누르고 있던 손가락·단추·스페이스를 놓은 것으로 한다(394차 — 앱이 탭 숨김·pagehide에서 부른다). 숨은 동안은 떼기·취소가 오지 않을 수 있어, 돌아오면
   * 남은 손가락과 새 손가락이 두 손가락 확대가 되고 숨은 동안 울린 조준 시계로 조준이 켜졌으며 단추 없이 화면 이동·끌기가 커서를 따라갔다.
   * 끌기 유령·올가미는 앱이 치운다(dropPress)
   */
  releaseHeld(): void {
    this.spaceHeld = false;
    this.dropTouches();
    this.rightDrag.cancel();
    this.el.classList.remove('cursor-grab');
  }

  /** 둘째 손가락이 닿으면 조준을 그만둔다(누르기로 치지 않고, 두 손가락 확대·이동으로) */
  private cancelAim(): void {
    clearTimeout(this.aimTimer);
    if (!this.aim) return;
    this.aim = null;
    this.overlay.aim = false;
    this.overlay.cursor = null;
    this.requestOverlay();
  }

  /**
   * 손가락 하나를 누른 자리의 타일(243차 — 마우스 누르기와 같은 규칙): 타일 고르기 중이면 그 번호(뗄 때 톡이면 넘긴다),
   * 다른 타일이면 활성으로 바꾸고 'activate'(톡·길게 누르기는 누르기가 아니고, 끌면 가운데 버튼처럼 그 타일을 옮긴다), 아니면 null
   */
  private touchTileAt(p: Pt): number | 'activate' | null {
    const tl = this.tiled();
    if (!tl) return null;
    const ti = this.tileAt(p);
    if (this.tilePick) return ti;
    if (ti < 0 || ti === tl.active) return null;
    this.activateTile(ti);
    return 'activate';
  }

  private startPinch(): void {
    const [a, b] = [...this.touches.values()] as [Pt, Pt];
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    // 타일 뷰포트(243차): 휠처럼 두 손가락 가운데 아래 타일을 활성으로 하고 그 타일을 확대한다
    const ti = this.tileAt(mid);
    if (ti >= 0) this.activateTile(ti);
    this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mid, cam: { ...this.camera() }, world: this.screenToWorld(mid.x, mid.y) };
    this.panning = null;
  }

  private movePinch(): void {
    const pz = this.pinch!;
    const [a, b] = [...this.touches.values()] as [Pt, Pt];
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
    const scale = clampScale(pz.cam.scale * (d / pz.d));
    const ar = this.area();
    const cx = pz.world.x - (mid.x - ar.x - ar.w / 2) / scale;
    const cy = pz.world.y + (mid.y - ar.y - ar.h / 2) / scale;
    this.setCamera({ cx, cy, scale }, false);
  }
}

function clampScale(s: number): number {
  return Math.min(Math.max(s, 1e-12), 1e12);
}

export function isDark(rgb: number): boolean {
  const r = (rgb >> 16) & 255;
  const g = (rgb >> 8) & 255;
  const b = rgb & 255;
  return r * 0.299 + g * 0.587 + b * 0.114 < 128;
}

function isTyping(ev: KeyboardEvent): boolean {
  const t = ev.target as HTMLElement | null;
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
}

export function emptyOverlay(): OverlayState {
  return {
    cursor: null,
    crosshair: true,
    pickbox: 5,
    windowRect: null,
    selection: [],
    cells: [],
    hover: null,
    grips: [],
    snap: null,
    rubber: [],
    ghost: [],
    tracks: [],
    acquired: [],
    hotGrip: null,
    hotGrips: [],
    hoverGrip: null,
    dynInput: null,
    dynFields: null,
    lasso: null,
    preview: [],
    marks: [],
    quick: null,
    rooms: null,
    plan: null,
    points: null,
    runs: null,
    symbols: null,
    parking: null,
    stairs: null,
    elevs: null,
    tiles: null, circuits: null, lights: null, covers: null,
    sewer: null,
    rebar: null,
    frame: null,
    walls: null,
    slabs: null,
    steel: null,
    roofs: null,
    paves: null,
    coats: null,
    ceils: null,
    bill: null,
    bim: null,
    billdiff: null,
    ground: null,
    changes: null,
    hit: null,
    tip: null,
    aim: false,
  };
}

/** AutoCAD 스냅 표지 모양(r: 반지름 픽셀). 지연된 접점은 접점 표지 오른쪽에 점 셋(…) */
function drawSnap(g: CanvasRenderingContext2D, p: Pt, kind: SnapKind, r = 6, deferred = false): void {
  g.save();
  // 중간 밝기 초록: 어두운·검은 바탕은 물론 흰 바탕(모형 흰 바탕·배치 용지)에서도 3:1 위(437차 — 옛 #2fd16b는 흰 위 2.0:1, WCAG 1.4.11)
  g.strokeStyle = '#1ca35a';
  g.lineWidth = 2;
  if (deferred) {
    g.fillStyle = '#1ca35a';
    for (let i = 0; i < 3; i++) g.fillRect(p.x + r * 1.4 + i * r * 0.6, p.y + r * 0.6, 2, 2);
  }
  g.beginPath();
  switch (kind) {
    case 'end':
      g.rect(p.x - r, p.y - r, r * 2, r * 2);
      break;
    case 'mid':
      g.moveTo(p.x, p.y - r);
      g.lineTo(p.x + r, p.y + r * 0.8);
      g.lineTo(p.x - r, p.y + r * 0.8);
      g.closePath();
      break;
    case 'cen':
    case 'gcen':
      g.arc(p.x, p.y, r, 0, Math.PI * 2);
      break;
    case 'qua':
      g.moveTo(p.x, p.y - r);
      g.lineTo(p.x + r, p.y);
      g.lineTo(p.x, p.y + r);
      g.lineTo(p.x - r, p.y);
      g.closePath();
      break;
    case 'int':
      g.moveTo(p.x - r, p.y - r);
      g.lineTo(p.x + r, p.y + r);
      g.moveTo(p.x - r, p.y + r);
      g.lineTo(p.x + r, p.y - r);
      break;
    case 'nea':
      g.moveTo(p.x - r, p.y - r);
      g.lineTo(p.x + r, p.y - r);
      g.lineTo(p.x - r, p.y + r);
      g.lineTo(p.x + r, p.y + r);
      g.closePath();
      break;
    case 'ins':
      g.moveTo(p.x - r, p.y - r);
      g.lineTo(p.x, p.y - r);
      g.lineTo(p.x, p.y);
      g.lineTo(p.x + r, p.y);
      g.lineTo(p.x + r, p.y + r);
      g.lineTo(p.x - r, p.y + r);
      g.closePath();
      break;
    case 'nod':
      g.arc(p.x, p.y, r, 0, Math.PI * 2);
      g.moveTo(p.x - r, p.y - r);
      g.lineTo(p.x + r, p.y + r);
      g.moveTo(p.x - r, p.y + r);
      g.lineTo(p.x + r, p.y - r);
      break;
    case 'per':
      g.moveTo(p.x - r, p.y - r);
      g.lineTo(p.x - r, p.y + r);
      g.lineTo(p.x + r, p.y + r);
      g.moveTo(p.x - r, p.y);
      g.lineTo(p.x, p.y);
      g.lineTo(p.x, p.y + r);
      break;
    case 'tan':
      g.arc(p.x, p.y, r * 0.8, 0, Math.PI * 2);
      g.moveTo(p.x - r, p.y - r);
      g.lineTo(p.x + r, p.y - r);
      break;
    default:
      g.rect(p.x - r, p.y - r, r * 2, r * 2);
  }
  g.stroke();
  g.restore();
}

export { tableKey };
