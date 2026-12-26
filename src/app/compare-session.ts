/**
 * 도면 비교 세션: 현재 도면과 비교 도면의 비교 결과, 변경 세트·구름, 화면 덧그림과 편집 뒤 다시 비교.
 *
 * 그리기는 뷰의 고리를 쓴다(view.ts는 고치지 않는다).
 * - modelStyleOverride: 현재 도면의 기본 장면을 한 색으로. 보통은 "차이 없음" 색(COMPARECOLORCOMMON)이고 위에
 *   "현재 도면에서만" 객체(COMPARECOLOR1)를 덧그린다. 차이가 공통보다 많으면 거꾸로 기본 장면을 COMPARECOLOR1로,
 *   공통 객체를 회색으로 덧그린다(메인 스레드에서 만드는 장면을 작게 — 공통점 없는 5만 객체 두 도면도 빠르게).
 * - modelExtras: 위 덧그림, "비교 도면에서만" 객체(엔진 워커가 비교 도면의 나머지 객체를 숨기고 그린 장면 — 그 도면의
 *   블록·도면층·글꼴을 쓴다, COMPARECOLOR2), 구름형 리비전(주황 30, 현재 세트 노랑 2).
 * 비교 도면의 객체는 그리기만 한다(고르기·스냅·저장되지 않는다).
 */
import type { CadDocument, Entity, LwPolylineEntity, LwVertex } from '../core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../core/model';
import { aciToRgb } from '../core/color';
import { BoxList, type EntityBox } from '../render/displaylist';
import { type LayerState, layerStates } from '../render/styles';
import type { GpuScene } from '../render/webgl';
import type { SceneMessage } from '../worker/protocol';
import { entityBounds } from '../edit/geom';
import { type Box, type ChangeSet, type CompareResult, type CompareSettings, boxValid, changeSets, cloudArc, cloudOf, compareDrawings, compareMargin, diagonal, hiddenLayers, parseCompareColor, setOutlines, unionBox } from '../edit/compare';
import type { Change } from '../edit/compare/changes';
import type { Whole } from '../edit/compare/diff';
import { matched, orderChanges } from '../edit/compare/order';
import { spaceAsModel, viewChanges } from '../edit/compare/viewdiff';
import { isChangeMark, markKey } from '../edit/compare/marks';
import type { Affine } from '../edit/viewtools/xcompare';
import type { App } from './app';
import type { DocState } from './docstate';
import type { EndlessLines } from './endless';
import { OverlayScene, SpaceScene } from './scene';
import { isDark } from './view';
import { visibleInterval } from './ui/dom';
import { compareSettings } from './compare-vars';
import { packLw } from '../core/lwpoly';

/** 비교할 도면 */
export interface CompareSource {
  /** 표시 이름(파일 이름) */
  name: string;
  doc: CadDocument;
  /** 모형 공간 범위(읽을 때 그린 장면에서) */
  bounds: Box | null;
  /** 모형 공간 객체 상자(읽을 때 그린 장면에서) */
  boxes: Map<string, Box>;
  /** 파일 크기(바이트, 모르면 0) */
  size: number;
  /** 워커 문서 번호(파일에서 읽었으면 이 세션이 가진다 — 끝나면 닫는다) */
  workerDocId: number;
  /** 열린 도면이면 그 상태(워커 문서는 그 도면의 것) */
  open?: DocState;
  /** 이 도면이 앞이라고 사용자가 정했다(여러 도면 비교 — 791차). 저장한 때로 가리지 않는다 */
  before?: boolean;
  /** 그 창에서 해치까지 보았다(796차) */
  hatch?: boolean;
  /** 그 창에서 바뀐 데가 있던 공간들(797차). 첫째부터 견주고, 둘 넘게 있으면 막대에서 고른다 */
  spaces?: readonly ComparedSpace[];
  /** 모형이 통째로 옮겨졌으면 그 만큼: 배치의 뷰포트도 그만큼 옮긴 데를 본다 */
  whole?: Whole | null;
}

/** 견줄 공간: 두 도면에서의 블록 열쇠와 배치 이름(모형이면 빈 글), 바뀐 곳의 수 */
export interface ComparedSpace {
  cur: string;
  cmp: string;
  name: string;
  places: number;
}
const MODEL: ComparedSpace = { cur: MODEL_SPACE, cmp: MODEL_SPACE, name: '', places: 0 };

/** 구름 색(ACI): 다른 세트 주황, 현재 세트 노랑 */
export const CLOUD_ACI = 30;
export const CLOUD_CURRENT_ACI = 2;
/** 흰 종이에서는 노랑이 보이지 않아 자홍으로(797차) */
const CLOUD_ON_PAPER = 6;
/** 편집 뒤 다시 비교하기까지(ms) */
export const RECOMPARE_DELAY = 1500;
/** 편집할 때마다 다시 만들 덧그림의 크기 한도 */
const LIVE_LIMIT = 5000;

type Extra = { gpu: GpuScene; styles: (dark: boolean, bg: number, lwDisplay: boolean) => Float32Array };
/** "비교 도면에서만" 장면(워커가 그린 것 또는 메인 스레드에서 만든 것) */
interface CmpScene extends Extra {
  /** 워커 장면은 묶은 상자(BoxList), 메인 덧그림은 배열 */
  entities: { filter(f: (b: EntityBox) => boolean): EntityBox[] };
  lines: EndlessLines;
  dispose(): void;
}
/** 목록에서 고른 줄이 가리키는 자리(785차): 앞뒤 객체의 상자. 도면의 쪽(cur · cmp)은 색으로 가린다 */
export interface Mark {
  cur: Box | null;
  cmp: Box | null;
}

/** 견준 도면 하나 */
export interface Compared {
  doc: CadDocument;
  /** 파일 이름 */
  name: string;
  /** 두 파일의 이름이 같을 수 있으면 그 판을 가르는 말(「현재 버전」 · 「이전 버전」) */
  when?: string;
}

/** 바뀐 것 목록이 보는 비교. 도면 비교와 외부 참조 비교가 함께 쓴다(786차) */
export interface ListedCompare {
  /** 화면에 보이는 도면(외부 참조 비교면 참조를 넣은 도면). 표와 번호는 이 도면에 넣는다 */
  readonly st: DocState;
  readonly closed: boolean;
  readonly settings: CompareSettings;
  /** 다시 비교하면 새것이 된다 */
  readonly result: Pick<CompareResult, 'onlyCurrent' | 'onlyCompare' | 'renamed' | 'marks'> | null;
  /** 차이 객체의 상자들. 자리가 바뀌면 새것이 된다 */
  readonly diffBoxes: readonly (Box | null)[];
  readonly clouds: readonly { set: number; verts: LwVertex[] }[];
  /** 견준 두 도면 */
  readonly pair: { cur: Compared; cmp: Compared };
  /** 견줄 때 뺀 도면층 */
  readonly hiddenLayer: ((layer: string) => boolean) | undefined;
  /** 외부 참조가 놓인 자리들의 수, 돌리거나 키우거나 비춰 놓은 것이 있는지, 첫 자리의 배율. 도면 비교면 없다 */
  readonly placed?: { n: number; turned: boolean; scale: number };
  /** 비교 도면이 앞이라고 정해져 있다 */
  readonly ordered?: boolean;
  /** 도면에 넣은 표와 번호에 적는 이 비교의 이름 */
  readonly markKey: string;
  /** 차이 객체의 상자와 든 변경 세트(놓인 자리마다). 없으면 빈 줄 */
  placesOf(side: 'cur' | 'cmp', handle: string): { box: Box | null; set: number }[];
  /** 견준 도면의 좌표로 본 상자 */
  ownBox(side: 'cur' | 'cmp', handle: string): Box | null;
  mark(list: Mark[], flip: boolean, set: number): void;
  geometry(): { diag: number; margin: number };
  /** 누르고 있는 동안 한쪽 도면의 것만 보인다(788차). 화살표도 감추고 구름은 둔다. null이면 도로 둘 다 */
  peek(side: 'cur' | 'cmp' | null): void;
  /** 견주는 공간의 블록 열쇠(현재 도면에서). 없으면 모형 */
  readonly home?: string;
  /** 배치를 견줄 때 뷰포트에서 바뀐 것들. flip = 현재 도면이 앞이다 */
  views?(flip: boolean): Change[];
  /** 외부 참조가 놓인 자리마다의 옮김. 도면 비교면 없다 */
  readonly spread?: readonly Affine[];
  /** 참조 안에서 바뀌지 않은 것들: 네모에 닿는 수와, 그 참조를 넣은 객체(통째로 한 상자라 세지 않는다). 도면 비교면 없다 */
  crowd?(): { own: ReadonlySet<string>; count(b: Box): number };
  /** 견주지 않는 것(표와 번호)만 더했으니 다시 비교하지 않는다. gen0 = 넣기 전의 도면 gen */
  settle?(gen0: number): void;
}

type Override = (s: DocState) => ((data: Float32Array) => Float32Array) | null;
type Extras = (s: DocState) => Extra[];

/** 한쪽만 보는 동안의 설정 */
export const peeked = (s: CompareSettings, only: 'cur' | 'cmp' | null): CompareSettings => (only ? { ...s, show1: only === 'cur', show2: only === 'cmp' } : s);

/** 비교 색상 글 → RGB(ACI 7은 배경에 따라) */
export function compareRgb(text: string, dark: boolean, fallbackAci: number): number {
  const c = parseCompareColor(text);
  if (!c) return aciToRgb(fallbackAci, dark);
  return 'aci' in c ? aciToRgb(c.aci, dark) : c.rgb;
}

/** 스타일 자료의 색을 한 색으로 바꾼 사본(보임 플래그는 그대로, hide면 모두 숨김) */
export function recolorStyles(data: Float32Array, rgb: number, hide = false): Float32Array {
  const out = new Float32Array(data);
  const r = ((rgb >> 16) & 255) / 255;
  const g = ((rgb >> 8) & 255) / 255;
  const b = (rgb & 255) / 255;
  for (let o = 0; o + 7 < out.length; o += 8) {
    out[o] = r;
    out[o + 1] = g;
    out[o + 2] = b;
    if (hide) out[o + 5] = 0;
  }
  return out;
}

/** 도면의 범위에서 바뀐 것 목록이 넣은 표와 번호를 뺀 것(786차) */
function plainBounds(doc: CadDocument, space: string, whole: Box | null, boxes: Iterable<EntityBox | readonly [string, Box]>): Box | null {
  const skip = new Set(entitiesIn(doc, space).flatMap((e) => (isChangeMark(e) ? [e.handle] : [])));
  if (!skip.size) return whole;
  let out: Box | null = null;
  for (const x of boxes) {
    const [h, b] = 'handle' in x ? [x.handle, x] : x;
    if (skip.has(h) || !boxValid(b)) continue;
    out ??= { minX: b.minX, minY: b.minY, maxX: b.maxX, maxY: b.maxY };
    out.minX = Math.min(out.minX, b.minX);
    out.minY = Math.min(out.minY, b.minY);
    out.maxX = Math.max(out.maxX, b.maxX);
    out.maxY = Math.max(out.maxY, b.maxY);
  }
  return out;
}

/** 고른 줄의 상자들과, 앞에서 뒤로 긋는 화살표. flip = 현재 도면이 앞이다 */
export function markShapes(list: readonly Mark[], flip: boolean, pad: number, settings: CompareSettings, aci = CLOUD_CURRENT_ACI): LwPolylineEntity[] {
  const shapes: LwPolylineEntity[] = [];
  const add = (pts: [number, number][], closed: boolean, color: LwPolylineEntity['color']): void => {
    const verts = pts.map(([x, y]) => ({ x, y, bulge: 0, startWidth: 0, endWidth: 0 }));
    shapes.push({ type: 'LWPOLYLINE', ...entityDefaults(), handle: `CMPMK${shapes.length + 1}`, layer: '0', color, lineweight: 0, ...packLw(verts), closed, plinegen: false, constantWidth: 0, elevation: 0 });
  };
  const paint = (text: string): LwPolylineEntity['color'] => {
    const c = parseCompareColor(text);
    return !c ? { aci } : 'aci' in c ? { aci: c.aci } : { aci: 7, rgb: c.rgb };
  };
  for (const m of list) {
    for (const [b, color] of [[m.cmp, settings.color2], [m.cur, settings.color1]] as const)
      if (b) add([[b.minX - pad, b.minY - pad], [b.maxX + pad, b.minY - pad], [b.maxX + pad, b.maxY + pad], [b.minX - pad, b.maxY + pad]], true, paint(color));
    const [from, to] = flip ? [m.cur, m.cmp] : [m.cmp, m.cur];
    if (!from || !to) continue;
    const [x0, y0, x1, y1] = [(from.minX + from.maxX) / 2, (from.minY + from.maxY) / 2, (to.minX + to.maxX) / 2, (to.minY + to.maxY) / 2];
    const d = Math.hypot(x1 - x0, y1 - y0);
    if (d <= pad) continue;
    const [ux, uy] = [(x1 - x0) / d, (y1 - y0) / d];
    const h = Math.min(d / 3, pad * 3);
    add([[x0, y0], [x1, y1], [x1 - h * (ux - uy * 0.5), y1 - h * (uy + ux * 0.5)], [x1 - h * (ux + uy * 0.5), y1 - h * (uy - ux * 0.5)], [x1, y1]], false, { aci });
  }
  return shapes;
}

/** 공간의 최상위 객체 */
function entitiesIn(doc: CadDocument, space: string): Entity[] {
  return doc.blocks.get(space)?.entities ?? [];
}

export class CompareSession implements ListedCompare {
  result: CompareResult | null = null;
  settings: CompareSettings;
  /** 변경 세트와 그 차이 객체 상자(번호는 diff와 같다) */
  sets: ChangeSet[] = [];
  diff: { side: 'cur' | 'cmp'; handle: string }[] = [];
  diffBoxes: (Box | null)[] = [];
  /** 구름(세트 번호, 정점) */
  clouds: { set: number; verts: LwVertex[] }[] = [];
  /** 보고 있는 변경 세트(-1 = 없음) */
  current = -1;
  /** 마지막 비교에 걸린 시간(ms): 맞추기, 이 도면 덧그림, 변경 세트·구름, 비교 도면 장면(워커) */
  timing = { compare: 0, scenes: 0, sets: 0, worker: 0 };
  /** 비교 중(다시 비교 포함) */
  busy = false;
  closed = false;
  /** 결과가 바뀔 때(도구막대가 듣는다) */
  onUpdate: (() => void) | null = null;
  /** 다시 비교한 뒤 */
  onRecompared: (() => void) | null = null;
  /** 0.25초마다(도구막대 보이기 등) */
  onTick: (() => void) | null = null;

  /**
   * 이 도면 쪽 덧그림: inverted가 거짓이면 "현재 도면에서만" 객체(기본 장면은 회색),
   * 참이면 공통 객체(기본 장면은 COMPARECOLOR1)
   */
  private inverted = false;
  private curScene: OverlayScene | null = null;
  /** 비교한 뒤 고친 객체(다시 비교하기 전까지 COMPARECOLOR1) */
  private editScene: OverlayScene | null = null;
  /** 비교 도면에서만 있는 객체(워커가 그린 장면) */
  private cmpScene: CmpScene | null = null;
  private cmpSerial = 0;
  private cloudScene: OverlayScene | null = null;
  private marks: { list: Mark[]; flip: boolean } | null = null;
  private markScene: OverlayScene | null = null;
  /** 바뀐 것 목록이 도면에 넣은 표 · 번호 · 구름(786차): 견주지 않은 것이라 비교 색이 아니라 제 색으로 보인다 */
  private noteScene: OverlayScene | null = null;
  private spots: { of: unknown; at: Map<string, number> } | null = null;
  /** 비교할 때의 현재 도면 객체(편집으로 바뀐 것을 찾는다) */
  private snap = new Map<string, Entity>();
  private gen = -1;
  private seenGen = -1;
  private lastChange = 0;
  /** 250 ms 편집 따라가기 시계를 끄는 함수(394차 — 보이는 동안만 돈다) */
  private stopTick: () => void = () => {};
  private prevOverride: Override | null = null;
  private prevExtras: Extras | null = null;
  private prevRestore: (() => void) | null = null;
  private readonly override: Override;
  private readonly extras: Extras;
  private readonly restore: () => void;
  private recolorCache = new WeakMap<Float32Array, { key: string; out: Float32Array }>();
  private ver = 0;
  /** 견주는 공간 */
  space: ComparedSpace;
  /** 견주는 공간을 모형 자리에 놓은 두 도면. 견주는 셈은 모형만 본다 */
  private laid: { cur: CadDocument; cmp: CadDocument };
  /** 비교 도면의 배치마다의 장면에서 온 상자와 범위 */
  private readonly papers = new Map<string, { boxes: Map<string, Box>; bounds: Box | null }>();
  /** 뷰포트에서 바뀐 것들(뒤 도면이 현재 도면일 때의 꼴) */
  private viewed: Change[] = [];
  /** 이 비교에서만 해치까지 본다: 도면 변수를 바꾸면 보기만 한 도면이 고친 것이 된다 */
  withHatch: boolean;

  constructor(
    readonly app: App,
    readonly st: DocState,
    readonly src: CompareSource,
  ) {
    // 비교 설정의 도면 변수는 이 도면 것(641차 — 활성 도면이 아니어도)
    this.withHatch = !!src.hatch;
    this.space = src.spaces?.[0] ?? MODEL;
    this.laid = this.lay();
    this.settings = this.readSettings();
    this.override = (s) => (s === this.st && !this.closed && this.home === MODEL_SPACE ? (d) => this.recolorBase(d) : (this.prevOverride?.(s) ?? null));
    this.extras = (s) => (s === this.st && !this.closed && this.home === MODEL_SPACE ? this.extraScenes() : (this.prevExtras?.(s) ?? []));
    this.restore = () => {
      this.prevRestore?.();
      if (!this.closed) this.rebuildScenes();
    };
  }

  // -------------------------------------------------------------------------
  // 비교
  // -------------------------------------------------------------------------

  /** 비교 설정. 여러 도면 비교에서 해치까지 본 짝을 열었으면 해치도 본다 */
  private readSettings(): CompareSettings {
    const s = compareSettings(this.st.doc);
    return this.withHatch ? { ...s, hatch: true } : s;
  }
  /** 도면 변수는 그대로 두고 해치를 뺀다 */
  leaveHatch(): void {
    this.withHatch = false;
    void this.recompare();
  }

  private lay(): { cur: CadDocument; cmp: CadDocument } {
    return { cur: spaceAsModel(this.st.doc, this.space.cur), cmp: spaceAsModel(this.src.doc, this.space.cmp) };
  }
  /** 비교 도면의 배치를 그려 상자를 받는다. 모형의 것은 읽을 때 왔다 */
  async ready(): Promise<void> {
    const { cmp } = this.space;
    if (cmp === MODEL_SPACE || this.papers.has(cmp)) return;
    const { list, boxes } = await this.app.engine.build(this.src.workerDocId, cmp);
    const at = new Map<string, Box>();
    for (const b of boxes ? new BoxList(boxes) : list.entities) at.set(b.handle, b);
    const bounds = Number.isFinite(list.minX) && list.minX <= list.maxX ? { minX: list.minX, minY: list.minY, maxX: list.maxX, maxY: list.maxY } : null;
    this.papers.set(cmp, { boxes: at, bounds });
  }
  /** 다른 공간을 견준다 */
  async turnTo(space: ComparedSpace): Promise<void> {
    if (this.closed || this.busy || space === this.space) return;
    this.busy = true;
    this.onUpdate?.();
    const was = this.space;
    try {
      this.space = space;
      await this.ready();
      if (!this.closed && this.app.active === this.st) await this.app.setSpace(space.cur);
      if (this.closed) return;
      [this.current, this.srcBounds, this.extentOf] = [-1, undefined, null];
      this.compare();
    } catch (e) {
      this.space = was;
      throw e;
    } finally {
      this.busy = false;
      this.onUpdate?.();
    }
  }
  get home(): string {
    return this.space.cur;
  }
  /** 고른 것의 색 */
  private get lit(): number {
    return this.home === MODEL_SPACE ? CLOUD_CURRENT_ACI : CLOUD_ON_PAPER;
  }
  views(flip: boolean): Change[] {
    return flip ? [...this.viewsOf(true), ...this.orderOf(this.result!, true)] : this.viewed;
  }
  /** 그리는 차례만 바뀐 것들(808차) */
  private orderOf(r: CompareResult, flip: boolean): Change[] {
    const { cur, cmp } = this.laid;
    if (this.src.whole) return [];
    const m = matched(r);
    return flip ? orderChanges(cur, cmp, { onlyBefore: m.onlyAfter, onlyAfter: m.onlyBefore, renamed: r.renamed }, this.hiddenLayer) : orderChanges(cmp, cur, m, this.hiddenLayer);
  }
  private viewsOf(flip: boolean): Change[] {
    const { cur, cmp } = this.space;
    if (cur === MODEL_SPACE) return [];
    const [a, b] = [this.st.doc.layouts.find((l) => tableKey(l.blockName) === cur), this.src.doc.layouts.find((l) => tableKey(l.blockName) === cmp)];
    if (!a || !b) return [];
    const tol = 10 ** -this.settings.tolerance;
    // 앞뒤를 바꿔 볼 때는 모형이 옮겨진 만큼을 모르는 것으로 둔다
    return flip ? viewChanges(this.st.doc, a, this.src.doc, b, tol, null) : viewChanges(this.src.doc, b, this.st.doc, a, tol, this.src.whole ?? null);
  }

  /** 비교한다. 이 도면 쪽 그림과 변경 세트는 바로, 비교 도면 쪽 장면은 워커가 그려 오면 바꾼다 */
  compare(): CompareResult {
    const st = this.st;
    const s = (this.settings = this.readSettings());
    const t0 = performance.now();
    this.laid = this.lay();
    const r = compareDrawings(this.laid.cur, this.laid.cmp, { tolerance: s.tolerance, text: s.text, hatch: s.hatch, props: s.props });
    this.viewed = [...this.viewsOf(false), ...this.orderOf(r, false)];
    this.result = r;
    this.gen = this.seenGen = st.gen;
    this.snap = new Map();
    for (const e of entitiesIn(st.doc, this.home)) if (e.handle) this.snap.set(e.handle, e);
    const t1 = performance.now();
    this.disposeEdited();
    this.buildCurScene();
    const t2 = performance.now();
    this.computeSets();
    this.current = Math.min(this.current, this.sets.length - 1);
    this.buildCloudScene();
    this.marks = null;
    this.buildMarkScene();
    this.buildNoteScene();
    this.timing = { compare: t1 - t0, scenes: t2 - t1, sets: performance.now() - t2, worker: this.timing.worker };
    this.ver++;
    this.app.view.requestRender();
    this.onUpdate?.();
    void this.buildCmpScene();
    return r;
  }

  /** 다시 비교(도구막대에 "비교 중…"을 먼저 보이고) */
  async recompare(): Promise<void> {
    if (this.closed || this.busy) return;
    this.busy = true;
    this.onUpdate?.();
    await new Promise((r) => setTimeout(r, 30));
    try {
      if (!this.closed) this.compare();
    } finally {
      this.busy = false;
      this.onUpdate?.();
      if (!this.closed) this.onRecompared?.();
    }
  }

  private overlayOf(list: Entity[]): OverlayScene | null {
    if (!list.length) return null;
    const app = this.app;
    return new OverlayScene(app.view.renderer, this.st.doc, list, app.text, this.home, undefined, app.imageKeys, app.pdfPages);
  }

  /** 이 도면 쪽 덧그림(차이와 공통 중 작은 쪽) */
  private buildCurScene(): void {
    const r = this.result!;
    this.curScene?.dispose(this.app.view.renderer);
    const only = new Set(r.onlyCurrent);
    this.inverted = r.onlyCurrent.length > r.common;
    const list = entitiesIn(this.st.doc, this.home).filter((e) => e.type !== 'VIEWPORT' && only.has(e.handle) !== this.inverted);
    this.curScene = this.overlayOf(list);
  }

  /**
   * 비교 도면에서만 있는 객체의 장면: 워커가 비교 도면의 나머지 객체를 숨기고 그린다(메인 스레드를 막지 않는다).
   * 워커 문서가 없으면(비교하던 열린 도면을 닫았으면) 메인 스레드에서 만든다.
   */
  private async buildCmpScene(): Promise<void> {
    const r = this.result!;
    const serial = ++this.cmpSerial;
    const engine = this.app.engine;
    const id = this.src.workerDocId;
    const keep = new Set(r.onlyCompare);
    const t0 = performance.now();
    const renderer = this.app.view.renderer;
    let next: CmpScene | null = null;
    const workerAlive = !this.src.open || this.app.docs.includes(this.src.open);
    if (keep.size && workerAlive) {
      const { cmp } = this.space;
      const hide = entitiesIn(this.src.doc, cmp)
        .map((e) => e.handle)
        .filter((h) => h && !keep.has(h));
      // 숨기기·그리기·되돌리기를 잇달아 보낸다(워커는 차례로, 그리기는 기다림 없이 처리한다)
      engine.hide(id, hide);
      const p = engine.build(id, cmp);
      engine.hide(id, this.src.open ? [...this.src.open.hiddenObjects] : []);
      let msg: SceneMessage | null = null;
      try {
        msg = await p;
      } catch {
        msg = null;
      }
      if (this.closed || serial !== this.cmpSerial) return;
      if (msg) {
        const scene = new SpaceScene(renderer, msg, cmp);
        const layers = this.shownLayers(msg.layers);
        next = { gpu: scene.gpu, entities: scene.entities, lines: scene.source, styles: (dark, bg, lw) => scene.styleData(layers, 'compare', dark, bg, lw), dispose: () => scene.dispose(renderer) };
      }
    }
    if (!next && keep.size) next = this.mainThreadCmpScene(keep);
    if (this.closed || serial !== this.cmpSerial) {
      next?.dispose();
      return;
    }
    this.cmpScene?.dispose();
    this.cmpScene = next;
    this.timing.worker = performance.now() - t0;
    this.app.view.requestRender();
  }

  /**
   * 비교 도면의 도면층 상태에 현재 도면의 켜짐·동결을 얹는다: 비교 결과는 현재 도면의 상태로 고르므로(도움말), 비교 도면에서만
   * 끈 도면층의 객체도 보여야 구름이 빈 자리를 두르지 않는다(762차). 현재 도면에 없는 도면층은 비교 도면의 상태 그대로다
   */
  private shownLayers(layers: LayerState[]): LayerState[] {
    return layers.map((l) => {
      const cur = this.st.doc.layers.get(tableKey(l.name));
      return cur ? { ...l, on: !cur.off, frozen: cur.frozen } : l;
    });
  }

  /** 메인 스레드에서 만든 "비교 도면에서만" 장면(그 도면의 블록·도면층) */
  private mainThreadCmpScene(keep: Set<string>): CmpScene | null {
    const list = entitiesIn(this.src.doc, this.space.cmp).filter((e) => keep.has(e.handle));
    if (!list.length) return null;
    const renderer = this.app.view.renderer;
    const ov = new OverlayScene(renderer, this.src.doc, list, this.app.text, this.space.cmp);
    const ls = layerStates(this.src.doc);
    const states = this.shownLayers(ls.states);
    const layers = new Map([...ls.indexOf].map(([k, i]) => [k, states[i]!]));
    return { gpu: ov.gpu, entities: ov.entities, lines: ov.source, styles: (dark, bg, lw) => ov.styleData((k) => layers.get(k), dark, bg, lw), dispose: () => ov.dispose(renderer) };
  }

  /** 객체 상자: 이 도면은 기본 장면(편집한 것은 편집 덧그림), 비교 도면은 읽을 때의 장면, 없으면 기하 계산 */
  private boxesOf(side: 'cur' | 'cmp', handles: readonly string[]): (Box | null)[] {
    const doc = side === 'cur' ? this.st.doc : this.src.doc;
    let get: (h: string) => Box | undefined;
    if (side === 'cur') {
      const base = this.st.scenes.get(this.home);
      const ed = this.st.edits.get(this.home);
      const live = new Map<string, EntityBox>();
      for (const b of ed?.overlay?.entities ?? []) live.set(b.handle, b);
      get = (h) => (ed?.live.has(h) ? live.get(h) : ed?.hidden.has(h) ? undefined : base?.boxOf(h));
    } else {
      const { boxes } = this.papers.get(this.space.cmp) ?? this.src;
      get = (h) => boxes.get(h);
    }
    return handles.map((h) => {
      const b = get(h);
      if (boxValid(b)) return { minX: b.minX, minY: b.minY, maxX: b.maxX, maxY: b.maxY };
      const e = doc.entityIndex.get(h);
      if (!e) return null;
      try {
        return entityBounds(e, doc);
      } catch {
        return null;
      }
    });
  }

  /**
   * 이 도면의 범위. 바뀐 것 목록이 넣은 표와 번호는 뺀다(786차): 도면 옆에 놓은 표가 범위를 키우면 여백이 커져 구름이 다르게 묶이고, 다시 열었을 때
   * 목록의 번호가 넣은 번호와 어긋난다
   */
  private sceneBounds(): Box | null {
    const scene = this.st.scenes.get(this.home);
    if (!scene) return null;
    if (this.extentOf?.scene !== scene) this.extentOf = { scene, box: plainBounds(this.st.doc, this.home, scene.bounds, scene.entities) };
    return this.extentOf.box;
  }
  private srcBounds?: Box | null;
  private extentOf: { scene: unknown; box: Box | null } | null = null;

  /** 두 도면 범위와 대각선·여백·호 길이 */
  geometry(): { extent: Box | null; diag: number; margin: number; arc: number } {
    const own = this.papers.get(this.space.cmp) ?? this.src;
    const extent = unionBox([this.sceneBounds(), (this.srcBounds ??= plainBounds(this.src.doc, this.space.cmp, own.bounds, own.boxes.entries())), ...this.diffBoxes]);
    const diag = diagonal(extent);
    const margin = compareMargin(diag, this.settings.rcMargin);
    return { extent, diag, margin, arc: cloudArc(diag, margin) };
  }

  /** 변경 세트와 구름(여백·쉐이프가 바뀌면 이것만 다시) */
  computeSets(): void {
    const r = this.result;
    if (!r) return;
    // 뷰포트는 틀이 그대로이고 축척만 바뀌었어도 구름을 두른다
    const [cur, cmp] = [[...r.onlyCurrent, ...this.viewed.flatMap((c) => c.after?.handle ?? [])], [...r.onlyCompare, ...this.viewed.flatMap((c) => c.before?.handle ?? [])]];
    this.diff = [...cur.map((h) => ({ side: 'cur' as const, handle: h })), ...cmp.map((h) => ({ side: 'cmp' as const, handle: h }))];
    this.diffBoxes = [...this.boxesOf('cur', cur), ...this.boxesOf('cmp', cmp)];
    const g = this.geometry();
    this.sets = changeSets(this.diffBoxes, g.extent, g.margin);
    this.clouds = [];
    this.sets.forEach((set, i) => {
      for (const o of setOutlines(set, this.diffBoxes, g.margin, this.settings.rcShape)) {
        const verts = cloudOf(o, g.arc);
        if (verts.length >= 2) this.clouds.push({ set: i, verts });
      }
    });
  }

  private buildCloudScene(): void {
    const renderer = this.app.view.renderer;
    this.cloudScene?.dispose(renderer);
    this.cloudScene = null;
    if (!this.clouds.length) return;
    const list: LwPolylineEntity[] = this.clouds.map((c, i) => ({
      type: 'LWPOLYLINE',
      ...entityDefaults(),
      handle: `CMPRC${i + 1}`,
      layer: '0',
      color: { aci: c.set === this.current ? this.lit : CLOUD_ACI },
      lineweight: 0,
      ...packLw(c.verts),
      closed: true,
      plinegen: false,
      constantWidth: 0,
      elevation: 0,
    }));
    this.cloudScene = this.overlayOf(list);
  }

  // --- 바뀐 것 목록(ListedCompare) ---------------------------------------------

  get pair(): ListedCompare['pair'] {
    const { st, src, laid } = this;
    return { cur: { doc: this.home === MODEL_SPACE ? st.doc : laid.cur, name: st.name }, cmp: { doc: laid.cmp, name: src.name } };
  }
  get hiddenLayer(): ListedCompare['hiddenLayer'] {
    return hiddenLayers(this.st.doc, this.src.doc);
  }
  get ordered(): boolean {
    return !!this.src.before;
  }
  get markKey(): string {
    return markKey(`D|${this.src.name}${this.space.name && `|${this.space.name}`}`);
  }
  ownBox(side: 'cur' | 'cmp', handle: string): Box | null {
    return this.placesOf(side, handle)[0]?.box ?? null;
  }
  settle(gen0: number): void {
    if (this.gen !== gen0) return;
    this.gen = this.seenGen = this.st.gen;
    this.buildNoteScene();
    this.app.view.requestRender();
  }
  private buildNoteScene(): void {
    this.noteScene?.dispose(this.app.view.renderer);
    this.noteScene = this.overlayOf(entitiesIn(this.st.doc, this.home).filter(isChangeMark));
  }

  /** 차이 객체의 상자와 든 변경 세트(785차) */
  placesOf(side: 'cur' | 'cmp', handle: string): { box: Box | null; set: number }[] {
    if (this.spots?.of !== this.diff) {
      this.spots = { of: this.diff, at: new Map(this.diff.map((d, i) => [d.side + d.handle, i])) };
      this.setOf = new Int32Array(this.diff.length).fill(-1);
      this.sets.forEach((s, k) => s.items.forEach((i) => (this.setOf[i] = k)));
    }
    const i = this.spots.at.get(side + handle);
    return i === undefined ? [] : [{ box: this.diffBoxes[i] ?? null, set: this.setOf[i]! }];
  }
  private setOf = new Int32Array(0);

  /** 목록에서 고른 것을 상자로 두르고 앞에서 뒤로 화살표를 긋는다. flip = 현재 도면이 앞이다. 구름도 그 세트로 */
  mark(list: Mark[], flip: boolean, set: number): void {
    this.marks = list.length ? { list, flip } : null;
    this.buildMarkScene();
    if (set >= 0 && set !== this.current) {
      this.current = set;
      this.buildCloudScene();
      this.onUpdate?.();
    }
    this.app.view.requestRender();
  }

  private buildMarkScene(): void {
    this.markScene?.dispose(this.app.view.renderer);
    this.markScene = null;
    if (!this.marks || !this.result) return;
    const { list, flip } = this.marks;
    this.markScene = this.overlayOf(markShapes(list, flip, this.geometry().margin / 2, this.settings, this.lit));
  }

  /** 그래픽 문맥을 되찾은 뒤(GPU 자원이 사라졌다) */
  rebuildScenes(): void {
    if (!this.result) return;
    this.buildCurScene();
    this.buildCloudScene();
    this.buildMarkScene();
    this.markEdited();
    void this.buildCmpScene();
    this.app.view.requestRender();
  }

  /**
   * 설정이 바뀌었을 때. gen0 = 그 도면 변수를 바꾸기 전의 도면 `gen`: 그때 결과가 새것이었으면 이 설정 확정은 도면 바뀜이 아니라
   * 따라가기(`tick`)가 다시 비교하지 않게 본 것으로 둔다(701차 — 641차 다음 후보: 전에는 표시 설정(COMPARESHOWRC 등)을 바꾸면 멈춘 뒤
   * 다시 비교하고 「다시 비교했습니다」를 냈다; COMPARE 따라가기는 「changes to the current drawing」). 다시 비교할 설정 넷은 그대로
   */
  applySettings(names: string[], gen0?: number): void {
    if (this.closed) return;
    const prev = this.settings;
    if (names.includes('COMPAREHATCH')) this.withHatch = false;
    this.settings = this.readSettings();
    this.ver++;
    if (names.some((n) => /^COMPARE(TEXT|HATCH|PROPS|TOLERANCE)$/.test(n))) {
      void this.recompare();
      return;
    }
    if (gen0 !== undefined && this.gen === gen0) this.gen = this.seenGen = this.st.gen;
    if (prev.rcMargin !== this.settings.rcMargin || prev.rcShape !== this.settings.rcShape) {
      this.computeSets();
      this.current = Math.min(this.current, this.sets.length - 1);
      this.buildCloudScene();
    }
    this.app.view.requestRender();
    this.onUpdate?.();
  }

  // -------------------------------------------------------------------------
  // 변경 세트 이동
  // -------------------------------------------------------------------------

  /** d만큼 다음 세트로(돌아간다) 옮기고 그 세트로 줌 */
  step(d: number): ChangeSet | null {
    const n = this.sets.length;
    if (!n) return null;
    this.current = this.current < 0 ? (d > 0 ? 0 : n - 1) : (((this.current + d) % n) + n) % n;
    this.buildCloudScene();
    const b = this.sets[this.current]!.box;
    this.app.view.zoomRect(b.minX, b.minY, b.maxX, b.maxY, true, 0.08);
    this.app.view.requestRender();
    this.onUpdate?.();
    return this.sets[this.current]!;
  }

  // -------------------------------------------------------------------------
  // 그리기
  // -------------------------------------------------------------------------

  install(): void {
    const v = this.app.view;
    this.prevOverride = v.modelStyleOverride;
    this.prevExtras = v.modelExtras;
    this.prevRestore = v.onRestore;
    v.modelStyleOverride = this.override;
    v.modelExtras = this.extras;
    v.paperLook = this.paper;
    v.onRestore = this.restore;
    this.stopTick = visibleInterval(() => this.tick(), 250);
    v.requestRender();
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.stopTick();
    const v = this.app.view;
    if (v.modelStyleOverride === this.override) v.modelStyleOverride = this.prevOverride;
    if (v.modelExtras === this.extras) v.modelExtras = this.prevExtras;
    if (v.paperLook === this.paper) v.paperLook = null;
    if (v.onRestore === this.restore) v.onRestore = this.prevRestore;
    const renderer = v.renderer;
    this.curScene?.dispose(renderer);
    this.cmpScene?.dispose();
    this.cloudScene?.dispose(renderer);
    this.markScene?.dispose(renderer);
    this.noteScene?.dispose(renderer);
    this.disposeEdited();
    this.curScene = this.cloudScene = this.markScene = this.noteScene = null;
    this.cmpScene = null;
    // 파일에서 읽은 비교 도면은 워커에서도 닫는다
    if (!this.src.open) this.app.engine.closeDoc(this.src.workerDocId);
    v.requestRender();
    this.onUpdate?.();
  }

  /** 한 색으로 바꾼 스타일(같은 입력이면 다시 계산하지 않는다) */
  private recolored(data: Float32Array, rgb: number, hide: boolean): Float32Array {
    const key = `${this.ver}|${rgb}|${hide}`;
    const c = this.recolorCache.get(data);
    if (c && c.key === key) return c.out;
    const out = recolorStyles(data, rgb, hide);
    this.recolorCache.set(data, { key, out });
    return out;
  }

  peek(side: 'cur' | 'cmp' | null): void {
    this.only = side;
    this.app.view.requestRender();
  }
  private only: 'cur' | 'cmp' | null = null;
  /** 지금 보일 쪽 */
  private get look(): CompareSettings {
    return peeked(this.settings, this.only);
  }

  /** 배치를 견주면 종이의 그림. 뷰포트 너머의 모형은 견주지 않은 것이라 「차이 없음」의 색이다 */
  private readonly paper: NonNullable<App['view']['paperLook']> = (s) => {
    if (s !== this.st || this.closed || this.home === MODEL_SPACE || s.displaySpace !== this.home) return null;
    return { paper: (d) => this.recolorBase(d, false), model: (d) => this.recolored(d, compareRgb(this.look.colorCommon, false, 253), !this.look.showCommon), extras: this.extraScenes() };
  };

  private recolorBase(data: Float32Array, dark = isDark(this.app.view.modelBg)): Float32Array {
    const s = this.look;
    return this.inverted ? this.recolored(data, compareRgb(s.color1, dark, 82), !s.show1) : this.recolored(data, compareRgb(s.colorCommon, dark, 253), !s.showCommon);
  }

  private extraScenes(): Extra[] {
    const s = this.look;
    const st = this.st;
    const layerOf = (k: string) => st.layers.get(k);
    const out: Extra[] = [];
    const color1 = (dark: boolean) => compareRgb(s.color1, dark, 82);
    const cur = this.curScene;
    // 기본 장면 위의 덧그림: 감춘 쪽은 배경색으로 덮는다(기본 장면이 이미 같은 객체를 그렸다)
    const curItem: Extra | null = cur
      ? {
          gpu: cur.gpu,
          styles: (dark, bg, lw) => {
            const d = cur.styleData(layerOf, dark, bg, lw);
            if (this.inverted) return recolorStyles(d, s.showCommon ? compareRgb(s.colorCommon, dark, 253) : bg);
            return recolorStyles(d, s.show1 ? color1(dark) : bg);
          },
        }
      : null;
    const ed = this.editScene;
    const editItem: Extra | null = ed && s.show1 ? { gpu: ed.gpu, styles: (dark, bg, lw) => recolorStyles(ed.styleData(layerOf, dark, bg, lw), color1(dark)) } : null;
    const cmp = this.cmpScene;
    const cmpItem: Extra | null = cmp && s.show2 ? { gpu: cmp.gpu, styles: (dark, bg, lw) => this.recolored(cmp.styles(dark, bg, lw), compareRgb(s.color2, dark, 1), false) } : null;
    // COMPAREFRONT 1: 현재 도면 객체가 앞(나중에 그린다). 공통 객체 덧그림(inverted)은 늘 비교 도면 객체 아래
    const order = this.inverted ? (s.front === 2 ? [curItem, editItem, cmpItem] : [curItem, cmpItem, editItem]) : s.front === 2 ? [curItem, editItem, cmpItem] : [cmpItem, curItem, editItem];
    for (const x of order) if (x) out.push(x);
    const note = this.noteScene;
    if (note) out.push({ gpu: note.gpu, styles: (dark, bg, lw) => note.styleData(layerOf, dark, bg, lw) });
    const cl = this.cloudScene;
    if (cl && s.showRc) out.push({ gpu: cl.gpu, styles: (dark, bg, lw) => forceVisible(cl.styleData(layerOf, dark, bg, lw)) });
    const mk = this.markScene;
    if (mk && !this.only) out.push({ gpu: mk.gpu, styles: (dark, bg, lw) => forceVisible(mk.styleData(layerOf, dark, bg, lw)) });
    return out;
  }

  // -------------------------------------------------------------------------
  // 편집 따라가기
  // -------------------------------------------------------------------------

  /** 현재 도면이 바뀌었으면: 바뀐 객체를 곧바로 "현재 도면에서만" 색으로, 멈추면 다시 비교 */
  private tick(): void {
    if (this.closed) return;
    const st = this.st;
    if (!this.app.docs.includes(st)) {
      this.close();
      return;
    }
    this.onTick?.();
    if (st.gen === this.gen) return;
    const now = performance.now();
    if (st.gen !== this.seenGen) {
      this.seenGen = st.gen;
      this.lastChange = now;
      this.markEdited();
      return;
    }
    if (now - this.lastChange >= RECOMPARE_DELAY && !this.app.busyCommand && !this.busy) void this.recompare();
  }

  /**
   * 비교한 뒤 바뀐(새로 생기거나 고친) 객체를 곧바로 "현재 도면에서만" 색으로 덧그린다.
   * 이 도면 쪽 덧그림이 크지 않으면 지금 도면으로 다시 만든다(지우거나 고친 객체의 옛 그림이 바로 사라지게).
   */
  markEdited(): void {
    const r = this.result;
    if (!r) return;
    const st = this.st;
    const renderer = this.app.view.renderer;
    const only = new Set(r.onlyCurrent);
    const edited: Entity[] = [];
    const still: Entity[] = [];
    for (const e of entitiesIn(st.doc, this.home)) {
      if (e.type === 'VIEWPORT' || isChangeMark(e)) continue;
      if (this.snap.get(e.handle) !== e) edited.push(e);
      else if (only.has(e.handle) !== this.inverted) still.push(e);
    }
    if ((this.inverted ? r.common : r.onlyCurrent.length) <= LIVE_LIMIT) {
      this.curScene?.dispose(renderer);
      this.curScene = this.overlayOf(still);
    }
    this.disposeEdited();
    if (edited.length <= LIVE_LIMIT) this.editScene = this.overlayOf(edited);
    this.buildNoteScene();
    this.app.view.requestRender();
  }

  private disposeEdited(): void {
    this.editScene?.dispose(this.app.view.renderer);
    this.editScene = null;
  }

  // -------------------------------------------------------------------------
  // 조회
  // -------------------------------------------------------------------------

  /** 비교 도면에서만 있는 구성선 · 광선(상자가 없어 따로 — 767차) */
  compareLines(): EndlessLines | undefined {
    return this.cmpScene?.lines;
  }

  /** 비교 도면에서만 있는 객체의 상자(가져오기에서 고르는 데 쓴다) */
  compareBoxes(): EntityBox[] {
    const r = this.result;
    if (!r) return [];
    const scene = this.cmpScene;
    if (scene) return scene.entities.filter((b) => boxValid(b));
    const boxes = this.boxesOf('cmp', r.onlyCompare);
    const out: EntityBox[] = [];
    r.onlyCompare.forEach((h, i) => {
      const b = boxes[i];
      if (b) out.push({ handle: h, ...b });
    });
    return out;
  }

  /** 비교 결과가 지금 도면과 맞는지(편집 뒤 아직 다시 비교하지 않았으면 거짓) */
  get fresh(): boolean {
    return this.st.gen === this.gen;
  }
}

function forceVisible(d: Float32Array): Float32Array {
  for (let o = 5; o < d.length; o += 8) d[o] = 1;
  return d;
}
