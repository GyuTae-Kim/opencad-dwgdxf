/**
 * 진짜 App(src/app/app.ts)을 노드에서 만들기 위한 가짜 화면·명령행·엔진·글꼴. 시험 파일이 vi.mock으로 바꿔 끼운다:
 *   vi.mock('../../src/app/view', async (orig) => ({ ...(await orig()), CadView: (await import('./fakes')).FakeView }))
 * 이 모듈은 app.ts를 가져오지 않는다(바꿔 끼우는 동안 순환을 만들지 않는다).
 */
import type { EditOp } from '../../src/edit/session';
import type { MeasureResult } from '../../src/app/measure-result';
import { unmark } from '../../src/app/filetext';

type Pt = { x: number; y: number };

export function overlayState() {
  return {
    cursor: null as Pt | null,
    crosshair: true,
    pickbox: 5,
    windowRect: null as unknown,
    selection: [] as unknown[],
    cells: [] as unknown[],
    hover: null as unknown,
    grips: [] as Pt[],
    snap: null as unknown,
    rubber: [] as { pts: number[]; dashed?: boolean }[],
    ghost: [] as { segs: number[] }[],
    tracks: [] as unknown[],
    acquired: [] as Pt[],
    hotGrip: null as Pt | null,
    dynInput: null as string | null,
    marks: [] as unknown[],
    quick: null as ((q: unknown) => void) | null,
    rooms: null as ((q: unknown) => void) | null,
    plan: null as ((q: unknown) => void) | null,
    points: null as ((q: unknown) => void) | null,
    changes: null as ((q: unknown) => void) | null,
    hit: null as ((s: Pt, touch: boolean, press: boolean) => boolean) | null,
    tip: null as string | null,
  };
}

/** CadView 대신: 화면 크기 800×600, 축척 1(1 도면 단위 = 1픽셀) */
export class FakeView {
  overlay = overlayState();
  events: Record<string, (...a: unknown[]) => void> = {};
  renderer = {};
  el = { title: '', addEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0 }) };
  gridInfo: (() => unknown) | null = null;
  extraOverlay: unknown = null;
  onRestore: unknown = null;
  viewportModel: unknown = null;
  detail: unknown = null;
  layoutDetails = new Map<string, unknown>();
  shownXrefs = new Map<string, unknown>();
  pixelRatio = 1;
  overlayRequests = 0;
  width = 800;
  height = 600;
  constructor(_parent: unknown) {
    void _parent;
  }
  on(ev: Record<string, (...a: unknown[]) => void>): void {
    this.events = ev;
  }
  requestOverlay(): void {
    this.overlayRequests++;
  }
  requestRender(): void {}
  /** 탭이 숨거나 쪽을 떠날 때 앱이 부른다(394차 — 진짜 CadView는 누르고 있던 손가락·단추·스페이스를 놓은 것으로) */
  releaseHeld(): void {}
  /** 그림 내보내기가 그래픽 문맥을 되찾을 때까지 기다린다(408차 — 가짜는 늘 잃지 않음) */
  whenRestored(): Promise<boolean> {
    return Promise.resolve(true);
  }
  setState(): void {}
  pixelSize(): number {
    return 1;
  }
  camera() {
    return { cx: 0, cy: 0, scale: 1 };
  }
  visibleWorld(): [number, number, number, number] {
    return [-400, -300, 400, 300];
  }
  paperView(): { scale: number; visible: [number, number, number, number] } {
    return { scale: 1, visible: this.visibleWorld() };
  }
  screenToWorld(x: number, y: number): Pt {
    return { x, y };
  }
  worldToScreen(x: number, y: number): Pt {
    return { x, y };
  }
  paperPoint(x: number, y: number): Pt {
    return { x, y };
  }
  zoomExtents(): void {}
  zoomAll(): void {}
  zoomRect(): void {}
}

/** CommandLine 대신: 출력·프롬프트를 모은다 */
export class FakeCommandLine {
  lines: { text: string; cls?: 'err' | 'res'; measure?: MeasureResult }[] = [];
  prompt = '';
  acceptSpaces = false;
  onPrint: ((text: string, cls?: 'err' | 'res') => void) | null = null;
  onChange: ((t: string) => void) | null = null;
  input = { value: '' };
  el = { hidden: false };
  constructor(
    _parent: unknown,
    readonly host: { submit(t: string): void; cancel(): void },
  ) {
    void _parent;
  }
  /** 프롬프트·출력을 지켜보는 쪽(휴대폰 보기 모드의 측정 띠) */
  readonly watchers = new Set<{ prompt?(text: string): void; print?(text: string, cls?: 'err' | 'res', measure?: MeasureResult): void }>();
  /** 화면에 보일 프롬프트(도면 글 표시 그대로 — 진짜 명령행의 shownPrompt) */
  shownPrompt = '';
  /**
   * measure: 측정 명령이 결과 줄과 함께 넘긴 값(있을 때만 남긴다).
   * 진짜 명령행처럼 도면 글 표시(ft — U+2068·U+2069, 104차)는 빼고 모은다(보이는 글과 같게). 지켜보는 쪽에는 표시를 둔 글을 준다(106차)
   */
  print(text: string, cls?: 'err' | 'res', measure?: MeasureResult): void {
    const shown = text;
    // 447차: 날 오류 글 표시(rawMark — U+2066)도 뺀다(진짜 명령행은 그 자리를 lang 마디로 — 보이는 글에 표시 없음)
    text = unmark(text);
    this.onPrint?.(text, cls);
    for (const w of this.watchers) w.print?.(shown, cls, measure);
    this.lines.push(measure ? { text, cls, measure } : { text, cls });
  }
  setPrompt(text: string): void {
    this.shownPrompt = text;
    text = text.replace(/[⁨⁩]/g, '');
    this.prompt = text;
    for (const w of this.watchers) w.prompt?.(this.shownPrompt);
  }
  typeChar(): void {}
  toggleHistory(): void {}
}

/** EngineClient(워커) 대신: 편집을 모은다 */
export class FakeEngine {
  edits: { docId: number; ops: EditOp[] }[] = [];
  constructor(_fontBase: string) {
    void _fontBase;
  }
  edit(docId: number, ops: EditOp[]): void {
    this.edits.push({ docId, ops });
  }
  hide(): void {}
  closeDoc(): void {}
  async build(): Promise<never> {
    throw new Error('build');
  }
}

/** OutlineLibrary 대신 */
export class FakeFonts {
  constructor(_fontBase: string) {
    void _fontBase;
  }
  async require(): Promise<void> {}
  async requireLatin(): Promise<void> {}
  ready(): boolean {
    return true;
  }
  /** 윤곽 글꼴이 없는 셈: 한글과 한자는 「?」로 그린다. 이어받은 가짜가 면을 두었으면 그것 */
  cjkFaceOf(): unknown {
    return (this as { cjkFace?: unknown }).cjkFace;
  }
  box(): null {
    return null;
  }
}

/** 브라우저 전역(App 생성자가 쓰는 것만) */
export function browserGlobals(): { window: unknown; document: unknown } {
  return {
    window: {
      addEventListener() {},
      removeEventListener() {},
      setTimeout: (f: () => void, ms?: number) => setTimeout(f, ms),
      clearTimeout: (t: ReturnType<typeof setTimeout>) => clearTimeout(t),
    },
    document: { baseURI: 'http://localhost/', title: '', querySelector: () => null },
  };
}
