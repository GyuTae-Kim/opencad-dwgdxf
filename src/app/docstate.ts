/** 열린 도면 하나의 상태(메인 스레드) */
import type { LtVariant } from './psltscale';
import type { CadDocument, Layout, ViewportEntity } from '../core/model';
import { MODEL_SPACE, PAPER_SPACE, isPaperView, tableKey } from '../core/model';
import { annoDisplayFor } from '../edit/annoscale/view';
import { type UnitSettings, unitSettings } from '../core/units';
import type { LayerState } from '../render/styles';
import type { SceneMessage } from '../worker/protocol';
import { type OverlayScene, type SceneRenderer, SpaceScene } from './scene';
// 편집 세션은 형만(앱이 문서를 열 때 만든다 — 출력만 하는 DWG PDF 변환 쪽은 세션 없이 장면만 쓴다)
import type { EditSession } from '../edit/session';
import type { SavedTab } from '../io/savedtab';
import type { VpViewPatch } from './vpzoom';

export interface Camera {
  cx: number;
  cy: number;
  /** 장치 픽셀 / 도면 단위 */
  scale: number;
}

/** 모형 타일 뷰포트 하나: 화면 비율 좌표(0~1, 왼쪽 아래 원점)와 그 카메라 */
export interface Tile {
  ll: { x: number; y: number };
  ur: { x: number; y: number };
  /** 활성 타일이 아니면 이 카메라로 그린다(활성 타일의 카메라는 cameras에 있다) */
  cam: Camera | null;
  prev: Camera[];
}

/** 모형 공간을 나눈 타일 뷰포트(VPORTS). 하나뿐이면 null */
export interface TileSet {
  list: Tile[];
  active: number;
}

/** 공간 하나의 편집 상태(기본 장면을 다시 만들기 전까지) */
export interface SpaceEdits {
  /** 기본 장면에서 숨긴 객체 */
  hidden: Set<string>;
  /** 덧그림에 있는 객체 → 마지막으로 바뀐 세대 */
  live: Map<string, number>;
  overlay: OverlayScene | null;
  /** 기본 장면을 만든 세대 */
  baseGen: number;
}

export class DocState {
  /** 편집 세션(앱이 문서를 열 때 만든다) */
  session!: EditSession;
  /** 편집 세대(트랜잭션마다 1씩) */
  gen = 0;
  readonly edits = new Map<string, SpaceEdits>();
  /** 저장할 때 쓸 파일 이름(바뀔 수 있다) */
  saveName: string;
  /**
   * 주소로 받아 연 도면의 받은 주소(시작 주소 ?open=·시작 화면 「주소로 열기」·예제 도면 — 「링크 복사」가 공유 링크 ?open=에 넣는다).
   * 파일을 골라·끌어 놓아·최근 문서로 연 도면은 없다(넣을 주소가 없음)
   */
  sourceUrl?: string;
  /** 도면층 이름(대문자) → 상태(모든 공간이 함께 쓴다) */
  readonly layers = new Map<string, LayerState>();
  readonly scenes = new Map<string, SpaceScene>();
  /** 격자·스냅 간격(도면의 *Active 뷰포트 값, 없으면 단위별 기본값) */
  grid: { x: number; y: number; major: number };
  snap: { x: number; y: number; baseX: number; baseY: number };
  /** 숨긴 최상위 객체(HIDEOBJECTS·ISOLATEOBJECTS, 저장하지 않는다) */
  readonly hiddenObjects = new Set<string>();
  /** 숨긴 객체가 바뀔 때마다 오르는 수 */
  hiddenVersion = 0;
  /** PSLTSCALE: 뷰포트 축척별 모형 장면(선종류 배율 → 장면). 편집하면 버린다 */
  readonly ltVariants = new Map<string, LtVariant>();
  readonly ltPending = new Map<string, Promise<SpaceScene | null>>();
  /** 공간별 장면의 도면층 이름 목록(스타일 표의 도면층 번호 순) */
  private readonly sceneLayerNames = new Map<string, string[]>();
  readonly cameras = new Map<string, Camera>();
  readonly prevCameras = new Map<string, Camera[]>();
  /** 배치 뷰포트마다(핸들) ZOOM 이전이 되돌릴 뷰(MSPACE에서 바꾼 뷰포트의 뷰) */
  readonly vpPrevViews = new Map<string, VpViewPatch[]>();
  /** 모형 타일 뷰포트(VPORTS) */
  tiles: TileSet | null = null;
  space: string = MODEL_SPACE;
  readonly selection = new Set<string>();
  units: UnitSettings;
  readonly warnings: { code: string; message: string; count?: number }[] = [];
  /** 어느 글꼴에도 없어 네모로 그린 글자들(813차) */
  readonly boxed = new Set<string>();
  /** 성기게 그린 촘촘한 해치가 있는 공간(장면 열쇠) */
  readonly denseHatch = new Set<string>();
  layerVersion = 0;
  readonly buildPending = new Map<string, Promise<void>>();

  constructor(
    readonly docId: number,
    readonly doc: CadDocument,
    readonly name: string,
    readonly size: number,
    readonly readMs: number,
  ) {
    this.units = unitSettings(doc);
    const act = doc.vports.find((v) => v.name.toUpperCase() === '*ACTIVE');
    const def = doc.header.get('$MEASUREMENT') === 0 ? 0.5 : 10;
    const pos = (v: number | undefined) => (v && v > 0 && Number.isFinite(v) ? v : def);
    this.grid = { x: pos(act?.gridSpacing.x), y: pos(act?.gridSpacing.y), major: 5 };
    this.snap = { x: pos(act?.snapSpacing.x), y: pos(act?.snapSpacing.y), baseX: act?.snapBase.x ?? 0, baseY: act?.snapBase.y ?? 0 };
    for (const w of doc.warnings) this.warnings.push(w);
    this.saveName = name;
    if (this.layoutFor(PAPER_SPACE)) this.lastLayout = PAPER_SPACE;
  }

  spaceEdits(space: string): SpaceEdits {
    const key = tableKey(space);
    let e = this.edits.get(key);
    if (!e) {
      e = { hidden: new Set(), live: new Map(), overlay: null, baseGen: this.gen };
      this.edits.set(key, e);
    }
    return e;
  }

  get layouts(): Layout[] {
    return this.doc.layouts;
  }

  /** 블록 편집기로 연 블록(그 블록을 공간처럼 보고 고친다) */
  blockEdit: { name: string; key: string; back: string; depth: number } | null = null;

  /** 배치에서 뷰포트를 통해 모형을 다루는 중(MSPACE): 배치 공간 키와 뷰포트 핸들. 이때 space는 모형이다 */
  msVp: { layout: string; handle: string } | null = null;

  /**
   * 마지막으로 본 배치 공간(712차 — TILEMODE 0이 「the most-recently accessed named layout tab」으로). 처음 값은 파일의 활성 배치
   * (*Paper_Space — 저장할 때 마지막으로 본 배치, 713차). 지운 배치일 수 있어 읽기는 layoutTab으로
   */
  lastLayout: string | null = null;

  /** 배치 탭으로 갈 때의 배치: 마지막으로 본 배치, 지웠으면 탭 차례의 첫 배치(배치가 없으면 null) */
  get layoutTab(): string | null {
    if (this.lastLayout && this.layoutFor(this.lastLayout)) return this.lastLayout;
    const first = this.layouts.filter((l) => tableKey(l.blockName) !== MODEL_SPACE).sort((a, b) => a.tabOrder - b.tabOrder)[0];
    return first ? tableKey(first.blockName) : null;
  }

  /** 파일에 저장할 탭(713차): 지금 보는 탭(뷰포트 안이면 그 배치, 블록 편집기면 돌아갈 공간)과 마지막으로 본 배치 */
  get savedTab(): SavedTab {
    const key = tableKey(this.msVp?.layout ?? this.blockEdit?.back ?? this.space);
    const paper = key !== MODEL_SPACE && !!this.layoutFor(key);
    return { model: !paper, layout: paper ? key : this.layoutTab };
  }

  /** 화면에 그리는 공간(MSPACE 중이면 배치) */
  get displaySpace(): string {
    return this.msVp?.layout ?? this.space;
  }

  /** 배치 탭을 보고 있는지(MSPACE 포함) */
  get onLayout(): boolean {
    return this.msVp !== null || !this.isModel;
  }

  /** 모형처럼 그리는 공간(모형 공간, 블록 편집기) */
  get isModel(): boolean {
    return this.space === MODEL_SPACE || this.blockEdit !== null;
  }

  layoutFor(space: string): Layout | undefined {
    return this.doc.layouts.find((l) => tableKey(l.blockName) === space);
  }

  /**
   * 지금 공간(모형·배치)의 객체인가 — 객체 선택의 이전(P)·마지막(L)(649차)과 리스프 `ssget` 「P」·「L」(651차)이 같이 쓴다.
   * AutoCAD SELECT 「The Previous selection set is ignored if you switch spaces.」, AutoLISP ssget 「… ssget filters out objects from the space
   * not currently in effect」
   */
  inSpace(h: string): boolean {
    return this.doc.entityIndex.has(h) && this.session.ownerOf(h) === this.space;
  }

  /**
   * MSPACE 중인 배치 뷰포트 객체(아니면 null) — 지금 뷰포트를 찾는 셈 한 곳(662차: `shown`의 VP 동결과 `layerstate-core`
   * `currentViewport`가 같이 쓴다)
   */
  get msViewportEntity(): ViewportEntity | null {
    const ms = this.msVp;
    if (!ms) return null;
    const e = this.doc.blocks.get(tableKey(ms.layout))?.entities.find((x) => x.handle === ms.handle);
    return e && e.type === 'VIEWPORT' ? (e as ViewportEntity) : null;
  }

  /**
   * 보이는 객체인가 — 도면층이 꺼지거나 동결되지 않음(잠금은 보임). 객체 선택의 마지막(L)(650차)과 리스프 `ssget` 「L」(651차 —
   * AutoLISP 「Last visible object added to the database.」)이 같이 쓴다. `entlast`는 거르지 않는다(도움말 「need not be … on a thawed layer」).
   * 662차: 배치 뷰포트 안(MSPACE)이면 그 뷰포트에서 동결한 도면층(VPLAYER — VP 동결)의 객체도 안 보임 — 그리기가 그 뷰포트에서 숨기는 칸
   * (`frozenLayers`)과 같다(전에는 도면층 표만 봐 그 뷰포트에서 보이지 않는 객체를 L이 골랐다). 모형 탭·종이 공간은 VP 동결이 없어 그대로
   */
  shown(h: string): boolean {
    const e = this.doc.entityIndex.get(h);
    if (!e) return false;
    const k = tableKey(e.layer);
    const l = this.layers.get(k);
    if (l && (!l.on || l.frozen)) return false;
    return !this.vpFrozen(h, k);
  }

  /** 들어가 있는 배치 뷰포트에서 동결한 도면층의 이름(고르기 · 스냅 — 761차) */
  get vpFrozenNames(): readonly string[] | undefined {
    const e = this.msVp ? this.doc.entityIndex.get(this.msVp.handle) : undefined;
    return e?.type === 'VIEWPORT' ? e.frozenLayers : undefined;
  }

  /**
   * MSPACE 중인 배치 뷰포트에서 동결한(VPLAYER — VP 동결) 도면층의 모형 객체인가 — 그 뷰포트에서 안 보임(VPLAYER Freeze 「Objects on
   * frozen layers are not displayed, regenerated, or plotted.」). 뷰포트 찾기는 `msViewportEntity` 한 곳이고 `shown`(662차)·`thawed`(681차)가
   * 같이 쓴다. 그 뷰포트는 모형 공간만 비추니 종이 공간 객체는 VP 동결과 상관없다(문서 전체를 훑는 ssget 「A」가 종이 객체를 빼지 않게)
   */
  private vpFrozen(h: string, layerKey: string): boolean {
    const vp = this.msViewportEntity;
    return !!vp && this.session.ownerOf(h) === MODEL_SPACE && vp.frozenLayers.some((n) => tableKey(n) === layerKey);
  }

  /**
   * 동결하지 않은 도면층의 객체인가(동결은 그리기 상태 `layers` — `shown`과 같은 칸). 리스프 `ssget` 「A」(658차)와 객체 선택 「ALL」
   * (`allPick`)이 같이 쓴다. AutoLISP ssget: 「A」 = 「All objects are selected.」, 「X」 = 「Entire database.」(끔·동결 도면층까지 받는다고
   * 따로 적힘), 「:L」 = 「Allows for the selection of unlocked layers only.」 — 잠금을 빼는 꼴이 따로 있으니 「A」만이면 잠긴 도면층 객체도
   * 받고, 「X」만 동결까지 받으니 「A」는 동결 도면층만 뺀다(전에는 「A」가 「X」와 같아 동결한 도면층 객체까지 받았다).
   * 681차: MSPACE 중이면 그 뷰포트에 VP 동결한 도면층의 모형 객체도 동결로 센다 — AutoCAD SELECT 「All … except those objects on frozen
   * or on locked layers.」의 frozen과 VPLAYER 「Freeze」가 같은 낱말이고 그 뷰포트에서 같은 결과(안 보임)라 662차 원칙(보이는 객체 = 그
   * 뷰포트에서 보이는 것)과 같은 쪽(전에는 도면층 표만 봐 ERASE 「ALL」이 그 뷰포트에서 보이지 않는 객체까지 지웠다)
   */
  thawed(h: string): boolean {
    const e = this.doc.entityIndex.get(h);
    if (!e) return false;
    const k = tableKey(e.layer);
    return !this.layers.get(k)?.frozen && !this.vpFrozen(h, k);
  }

  /**
   * 객체 선택 「ALL」로 고르는 객체인가 — 도면층이 동결·잠금이 아님(끈 도면층 객체는 고른다). AutoCAD SELECT 「All: Selects all objects in
   * either model space or the current layout, except those objects on frozen or on locked layers.」(658차 — 전에는 `shown`을 써 끈 도면층
   * 객체를 빼고 잠긴 도면층 객체를 받았다). 동결은 `thawed` 한 곳, 잠금은 문서 도면층 표(`unlockedOnly`와 같은 칸)
   */
  allPick(h: string): boolean {
    const e = this.doc.entityIndex.get(h);
    return !!e && this.thawed(h) && !this.doc.layers.get(tableKey(e.layer))?.locked;
  }

  /**
   * 「모두」 꼴 고르기의 범위 한 곳 — 객체 선택 「ALL」·SELECTALL(Ctrl+A)·QSELECT 「전체 도면」·SELECTSIMILAR가 같이 쓴다(695차 — 전에는
   * ALL·SELECTALL은 장면 목록을 훑고 숨긴 객체는 엔진이 장면에서 빼기를 기다렸으며, QSELECT·SELECTSIMILAR는 문서 블록을 훑고 숨긴 객체를
   * 직접 뺐다: 그리지 않는 보이지 않는 객체(DXF 60)는 QSELECT·SELECTSIMILAR만, 숨긴 뒤 장면을 다시 짓기 전에는 ALL·SELECTALL만 골랐다).
   * 범위 = 지금 공간의 그려진 객체(장면 + 아직 장면에 안 든 편집 겹; 장면이 아직 없으면 문서 블록), 숨긴 객체(HIDEOBJECTS)·보이지 않는
   * 객체는 빼고 도면층 규칙은 `allPick`. 공간은 지금 공간만(SELECT 「All」 「Selects all objects in either model space or the current layout」)
   * 699차: 장면이 아직 없을 때(문서 블록 길)도 그리기가 빼는 것을 같은 셈으로 뺀다 — 배치의 전체 용지 뷰포트(`isPaperView`)와 주석 축척 밖
   * 주석 객체(ANNOALLVISIBLE 0 — 그리기와 같은 `annoDisplayFor(…).view`가 null). 전에는 장면이 생기면 빠지던 둘을 장면 전에는 골랐다(주석 객체를
   * ALL이 고르는지 AutoCAD 문장 없음 → 결정(12-11 — 원칙: 보이지 않는 객체는 고르지 않음 — 695차 그대로))
   */
  allRange(): string[] {
    const scene = this.scenes.get(this.space);
    const ed = this.edits.get(this.space);
    const base = scene?.entities ?? this.doc.blocks.get(this.space)?.entities ?? [];
    const anno = scene?.entities ? null : annoDisplayFor(this.doc, this.space);
    const seen = new Set<string>();
    const out: string[] = [];
    const take = (h: string): void => {
      if (!h || seen.has(h)) return;
      seen.add(h);
      if (ed?.hidden.has(h) && !ed.live.has(h)) return;
      const e = this.doc.entityIndex.get(h);
      if (!e || e.invisible || this.hiddenObjects.has(h) || !this.allPick(h)) return;
      if (!scene?.entities && (isPaperView(e) || (anno && !anno.view(e)))) return;
      out.push(h);
    };
    for (const b of base) take(b.handle);
    // 구성선 · 광선은 범위가 없어 상자 목록에 없다(767차 — 전에는 화면에 보여도 ALL · Ctrl+A · QSELECT에서 빠졌다)
    for (const h of scene?.source?.xlineHandles ?? []) take(h);
    if (scene?.entities) for (const b of ed?.overlay?.entities ?? []) take(b.handle);
    if (scene?.entities) for (const h of ed?.overlay?.source?.xlineHandles ?? []) take(h);
    return out;
  }

  /** 네모로 그린 글자를 적어 두고, 처음 나온 글자가 있으면 알릴 글을 낸다 */
  noteBoxed(chars: Iterable<string>): string | null {
    const fresh = [...chars].filter((c) => !this.boxed.has(c));
    if (!fresh.length) return null;
    for (const c of fresh) this.boxed.add(c);
    const all = this.warnings.findIndex((w) => w.code === 'font.missing');
    if (all >= 0) this.warnings.splice(all, 1);
    this.warnings.push({ code: 'font.missing', message: boxedText([...this.boxed]) });
    return boxedText(fresh);
  }

  addScene(renderer: SceneRenderer, msg: SceneMessage, space: string): SpaceScene {
    const key = tableKey(space);
    const old = this.scenes.get(key);
    // 옛 장면을 먼저 놓고 새 장면을 만든다 — 최고 메모리를 한 벌로(편집이 멈출 때마다 다시 짓는 길이다), 만들기 실패 때는 그 공간이 빈다(381차):
    // 만들다 던지면 놓은 옛 장면을 목록에서 빼고 던진다 — 전에는 놓은 옛 장면이 남아 놓은 버퍼로 그렸다(부른 쪽이 메모리 안내를 낸다)
    if (old) old.dispose(renderer);
    let s: SpaceScene;
    try {
      s = new SpaceScene(renderer, msg, key);
    } catch (e) {
      if (old) this.scenes.delete(key);
      throw e;
    }
    this.scenes.set(key, s);
    const names: string[] = [];
    for (const l of msg.layers) {
      const k = tableKey(l.name);
      names.push(k);
      if (!this.layers.has(k)) this.layers.set(k, { ...l });
    }
    this.sceneLayerNames.set(key, names);
    for (const w of msg.warnings) {
      if (w.code === 'font.missing') this.noteBoxed(w.chars ?? []);
      else this.warnings.push({ code: w.code, message: warningText(w.code), count: w.count });
    }
    // 무늬가 너무 촘촘해 성기게 그린 해치가 있는 공간: 확대하면 세부 장면이 보이는 곳만 원래 간격으로 다시 그린다
    if (msg.warnings.some((w) => w.code === 'hatch.pattern_truncated')) this.denseHatch.add(key);
    else this.denseHatch.delete(key);
    return s;
  }

  /** 장면의 스타일 표가 쓰는 도면층 상태 배열 */
  sceneLayers(space: string): LayerState[] {
    const names = this.sceneLayerNames.get(tableKey(space)) ?? [];
    return names.map((n) => this.layers.get(n)!);
  }

  /** 장면의 도면층 이름 → 번호 */
  sceneLayerIndex(space: string): Map<string, number> {
    const names = this.sceneLayerNames.get(tableKey(space)) ?? [];
    return new Map(names.map((n, i) => [n, i]));
  }

  touchLayers(): void {
    this.layerVersion++;
    for (const s of this.scenes.values()) s.invalidateStyles();
  }

  /** 선종류 배율 장면을 버린다 */
  dropLtVariants(renderer: SceneRenderer): void {
    for (const v of this.ltVariants.values()) v.scene.dispose(renderer);
    this.ltVariants.clear();
    this.ltPending.clear();
  }

  dispose(renderer: SceneRenderer): void {
    this.dropLtVariants(renderer);
    for (const s of this.scenes.values()) s.dispose(renderer);
    for (const e of this.edits.values()) e.overlay?.dispose(renderer);
    this.scenes.clear();
    this.edits.clear();
  }
}

/**
 * 두 고른 핸들 목록(고른 것의 사본 — `[...st.selection]`)이 같은 집합인지. 차례는 보지 않는다(고른 것은 겹치지 않는다).
 * 같은 고른 것은 대개 차례도 같아 앞에서부터 견주고, 차례가 다를 때만 집합으로 본다.
 * 411차: 전에는 고른 것을 견줄 일이 없을 때도 다시 그릴 때마다 고른 핸들을 모두 정렬해 글로 이었다(특성 팔레트·빠른 특성 — 고른 것 바뀜과 편집마다)
 */
export function sameSelection(a: readonly string[], b: readonly string[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (i === a.length) return true;
  const s = new Set(b);
  return a.every((h) => s.has(h));
}

/** 네모로 그린 글자들. 몇 자면 부호도 함께 적는다 */
export function boxedText(chars: readonly string[]): string {
  const list = chars.length > 12 ? chars.join('') : chars.map((c) => `${c} U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`).join(', ');
  return `이 기기의 글꼴에도 없는 글자를 네모로 그렸습니다: ${list}`;
}

export function warningText(code: string): string {
  switch (code) {
    case 'entity.unsupported':
      return '표시하지 않는 객체 종류가 있습니다.';
    case 'entity.not_drawn':
      return '형상 자료를 풀 수 없는 3D 솔리드·영역과 그림이 없는 사용자 객체는 그리지 않았습니다.';
    case 'entity.failed':
      return '일부 객체를 그리지 못했습니다.';
    case 'entity.memory_dropped':
      return '메모리가 모자라 일부 객체를 그리지 못했습니다.';
    case 'block.missing':
      return '정의가 없는 블록 참조가 있습니다.';
    case 'block.recursive':
      return '자기 자신을 참조하거나 너무 깊은 블록을 건너뛰었습니다.';
    case 'block.expansion_limit':
      return '블록을 펼치는 양이 너무 많아 일부 블록 참조는 그리지 않았습니다.';
    case 'scene.piece_limit':
      return '그릴 조각이 너무 많아 남은 해치는 경계만, 남은 선은 실선으로 그렸습니다.';
    case 'spline.degree_limited':
      return '차수가 너무 큰 스플라인은 차수 25로 계산해 그렸습니다.';
    case 'spline.fit_limited':
      return '맞춤점이 너무 많은 곡선은 점을 잇는 꺾은선으로 그렸습니다.';
    case 'linetype.dash_limited':
      return '무늬 요소가 너무 많은 선종류와 해치 무늬는 실선으로 그렸습니다.';
    case 'xref.not_loaded':
      return '외부 참조 파일은 열지 않았습니다.';
    case 'hatch.pattern_truncated':
      return '무늬가 아주 촘촘한 해치는 멀리서 볼 때 경계와 성긴 무늬로 그리고, 확대하면 보이는 곳을 원래 간격으로 그립니다.';
    case 'hatch.fill_limited':
      return '경계 고리가 너무 많이 겹쳐 든 채우기 해치는 채우지 않고 경계만 그렸습니다.';
    case 'shape.unsupported':
      return '도형 파일(SHX)이 없어 쉐이프 객체를 그리지 못했습니다. SHXFONTS로 도형 파일을 불러올 수 있습니다.';
    case 'dimension.generated':
      return '치수 블록이 없는 치수는 치수 스타일대로 다시 만들어 그렸습니다(저장하면 이 그림으로 블록을 지어 넣습니다).';
    case 'dimension.simple':
      return '치수 블록이 없고 치수 스타일대로 다시 만들 수 없는 치수는 정의점으로 간단히 그렸습니다(저장한 파일에는 이 그림을 넣지 않습니다).';
    case 'table.generated':
      return '그림 블록이 없는 표는 셀 자료로 다시 만들어 그렸습니다(저장하면 이 그림으로 블록을 지어 넣습니다).';
    case 'ole.no_position':
      return 'R2000 이전 DWG에서 읽은 OLE 객체(붙여 넣은 표·그림)는 위치를 알 수 없어 그리지 않았습니다. 같은 버전 DWG로 저장하면 그대로 남습니다.';
    case 'ole.frame_only':
      return 'OLE 객체(붙여 넣은 표·그림)는 내용 없이 틀만 그립니다.';
    case 'font.unavailable':
      return '글꼴을 받지 못해 일부 문자를 대체 글꼴로 그렸습니다.';
    default:
      return code;
  }
}
