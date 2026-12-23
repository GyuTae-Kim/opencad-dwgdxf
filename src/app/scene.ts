/** 메인 스레드가 가진 공간 장면(GPU 자원 + 스타일 해석 정보) */
import type { CadDocument, Entity, Layout, ViewportEntity } from '../core/model';
import { tableKey } from '../core/model';
import { BoxList, type DisplayList, type EntityBox } from '../render/displaylist';
import { SceneBuilder, spaceTolerance, viewportOk } from '../render/build';
import type { TextEngine } from '../text/layout';
import type { BlockProps, LayerState, PlotStyle, StyleSpec } from '../render/styles';
import type { CtbTable } from '../render/ctb';
import { HIDDEN_STYLE, StyleTable, displayFlags, resolveStyles } from '../render/styles';
import type { GLRenderer, GpuScene } from '../render/webgl';
import type { SceneMessage } from '../worker/protocol';
import { bulgePolylinePoints, circlePoints, ellipsePoints, nurbsPoints } from '../geom/curves';
import { lwVertices } from '../core/lwpoly';
import { polyVertices } from '../core/polyverts';
import { splineCtrl, splineFit } from '../core/flat3';
import { plotOffset, setupScale, turnedMargins } from './papers';

/**
 * 장면이 쓰는 그리기 장치의 몫: 올리기·놓기만. 편집기는 WebGL 장치(GLRenderer), 화면 없이 출력만 하는 곳(DWG PDF 변환 쪽 — src/convert/pdf-make.ts)은
 * 아무것도 올리지 않는 장치를 준다 — 출력(export.ts)은 GPU 버퍼가 아니라 원본 표시 목록(source)을 읽는다
 */
export type SceneRenderer = Pick<GLRenderer, 'upload' | 'dispose'>;

/** 올리지 않는 장치: 장면은 원본 표시 목록만 쥔다(GPU 버퍼 자리는 빈 것) */
const NO_GPU = { chunks: [], groups: [], groupSize: 0, src: [] } as unknown as GpuScene;
export const NO_RENDERER: SceneRenderer = { upload: () => NO_GPU, dispose: () => {} };

export class SpaceScene {
  gpu: GpuScene;
  /** 원본 표시 목록(내보내기·문맥 복구용) */
  readonly source: DisplayList;
  readonly styles: StyleTable;
  /** 객체 상자(워커가 묶어 보낸 형식 그대로 — 필요한 상자만 꺼낸다) */
  readonly entities: BoxList;
  bounds: { minX: number; minY: number; maxX: number; maxY: number } | null;
  /** 주석 객체 수(배치 뷰포트마다 다른 주석 축척의 장면이 필요한지) */
  readonly annotative: number;
  private styleCache = new Map<string, Float32Array>();

  constructor(
    renderer: SceneRenderer,
    msg: SceneMessage,
    readonly space: string,
  ) {
    this.gpu = renderer.upload(msg.list);
    this.source = msg.list;
    this.styles = new StyleTable();
    try {
      for (const s of msg.styles) this.styles.intern(s as StyleSpec);
      this.entities = msg.boxes ? new BoxList(msg.boxes) : BoxList.from(msg.list.entities);
    } catch (e) {
      // 올린 뒤 메모리가 모자라 장면을 다 만들지 못하면(381차) 올린 GPU 버퍼를 놓는다 — 아무도 쥐지 않는 버퍼가 남지 않게
      renderer.dispose(this.gpu);
      throw e;
    }
    this.annotative = msg.annotative ?? 0;
    const l: DisplayList = msg.list;
    this.bounds = Number.isFinite(l.minX) && l.minX <= l.maxX ? { minX: l.minX, minY: l.minY, maxX: l.maxX, maxY: l.maxY } : null;
  }

  /** 스타일 표(도면층 상태·배경·뷰포트 동결 기준). 같은 조건이면 캐시를 쓴다. block(참조를 부착한 객체의 특성)은 key가 가른다 */
  styleData(layers: LayerState[], key: string, dark: boolean, bg: number, lwDisplay: boolean, vpFrozen?: Set<number>, plot?: PlotStyle, ctb?: CtbTable, block?: BlockProps): Float32Array {
    const k = `${key}|${dark}|${bg}|${lwDisplay}|${vpFrozen ? [...vpFrozen].join(',') : ''}|${plot ?? ''}|${ctb?.name ?? ''}|${displayFlags.fieldBackground}|${displayFlags.transparency}`;
    let d = this.styleCache.get(k);
    if (!d) {
      d = resolveStyles(this.styles, layers, { darkBackground: dark, backgroundRgb: bg, showLineweight: lwDisplay, defaultLineweight: 25, viewportFrozen: vpFrozen, plot: plot || ctb ? { style: plot ?? 'color', ctb } : undefined, block });
      // 외부 참조 장면은 호스트 도면층 버전마다 열쇠가 바뀌므로 너무 쌓이면 비운다
      if (this.styleCache.size >= 64) this.styleCache.clear();
      this.styleCache.set(k, d);
    }
    return d;
  }

  invalidateStyles(): void {
    this.styleCache.clear();
  }

  boxOf(handle: string): EntityBox | undefined {
    const i = this.entities.indexOf(handle);
    return i < 0 ? undefined : this.entities.at(i);
  }

  /** 편집으로 지우거나 바꾼 객체들의 옛 그림을 숨긴다 */
  hide(renderer: GLRenderer, handles: readonly string[]): void {
    const boxes = handles.map((handle) => this.boxOf(handle) ?? { handle, minX: 0, minY: 0, maxX: 0, maxY: 0 });
    renderer.hideEntities(this.gpu, this.source, boxes, HIDDEN_STYLE);
  }

  /** 그래픽 문맥을 되찾은 뒤 다시 올린다 */
  reupload(renderer: GLRenderer): void {
    this.gpu = renderer.upload(this.source);
  }

  dispose(renderer: SceneRenderer): void {
    renderer.dispose(this.gpu);
  }
}

/** 기본 장면의 그림이 제자리에서 벗어날 수 있는 거리(도면 단위): 현과 곡선 사이, 그리고 묶음 원점에서 잰 float32 좌표의 반올림(크기의 2^-17) */
export function sceneError(doc: CadDocument, space: string, b: SpaceScene['bounds'] | undefined): number {
  return Math.max(spaceTolerance(doc, space), b ? Math.hypot(b.maxX - b.minX, b.maxY - b.minY) / 131072 : 0);
}

/** 변환 m(도면 → 화면·쪽)으로 네모 r에 나오는 도면 네모(돌린 것은 감싼다). 되돌릴 수 없으면 null */
export function sourceRect(m: readonly number[], r: readonly number[]): [number, number, number, number] | null {
  const [a, b, c, d, e, f] = m as [number, number, number, number, number, number];
  const det = a * d - b * c;
  if (!det || !Number.isFinite(det)) return null;
  const xs: number[] = [];
  const ys: number[] = [];
  for (const x of [r[0]! - e, r[2]! - e])
    for (const y of [r[1]! - f, r[3]! - f]) {
      xs.push((d * x - c * y) / det);
      ys.push((a * y - b * x) / det);
    }
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** 자르기 경계들의 상자가 모두 겹친 네모의 네 꼭짓점(경계가 없으면 null, 겹치지 않으면 뒤집힌 네모) */
export function clipFrame(clips: readonly (readonly number[])[] | undefined): number[] | null {
  if (!clips?.length) return null;
  const r = [-Infinity, -Infinity, Infinity, Infinity];
  for (const c of clips) {
    const b = [Infinity, Infinity, -Infinity, -Infinity];
    c.forEach((v, i) => {
      b[i & 1] = Math.min(b[i & 1]!, v);
      b[(i & 1) + 2] = Math.max(b[(i & 1) + 2]!, v);
    });
    for (const i of [0, 1]) {
      r[i] = Math.max(r[i]!, b[i]!);
      r[i + 2] = Math.min(r[i + 2]!, b[i + 2]!);
    }
  }
  const [x0, y0, x1, y1] = r as [number, number, number, number];
  return [x0, y0, x1, y0, x1, y1, x0, y1];
}

/** 점들 [x, y, …]을 아핀 m으로 옮긴다 */
export const mapPoints = (m: readonly number[], pts: readonly number[]): number[] =>
  pts.map((v, i) => (i & 1 ? m[1]! * pts[i - 1]! + m[3]! * v + m[5]! : m[0]! * v + m[2]! * pts[i + 1]! + m[4]!));

/** 변환 m이 길이를 가장 크게 늘리는 배율 */
export function affineStretch(m: readonly number[]): number {
  const [a, b, c, d] = m as [number, number, number, number];
  const h = (a * a + b * b + c * c + d * d) / 2;
  const det = a * d - b * c;
  return Math.sqrt(h + Math.sqrt(Math.max(0, h * h - det * det)));
}

/** 세부 장면(깊이 확대 — detail.ts)으로 그릴 것 */
export interface RegionOptions {
  /** 확대해 보는 네모(모형 좌표). 곡선은 이 안에서 tolerance를 지키고, 그림은 이 안 것만 담는다 */
  focus: [number, number, number, number];
  /** 해치 무늬도 이 안만(촘촘해서 성기게 그린 해치를 원래 간격으로) */
  hatchRegion?: [number, number, number, number];
  /** 배치 뷰포트의 선종류 배율 · 주석 축척(psltscale.ts) */
  ltFactor?: number;
  annoScale?: string;
  annoAllVisible?: boolean;
  /** 부착한 참조: ByBlock 객체의 선종류(xreflt.ts) */
  byBlock?: string;
}

/**
 * 편집 덧그림: 기본 장면을 다시 만들기 전까지 바뀐 객체만 따로 그린다(기본 장면 위에).
 * region을 주면 기본 장면을 대신하는 세부 장면이다: 기본 장면과 같은 순서 · 투명도로 그린다(757차 — 전에는 모두 같은 깊이라 가리기나 채운 해치가
 * 확대하면 선 아래로 갔다)
 */
export class OverlayScene {
  gpu: GpuScene;
  readonly source: DisplayList;
  readonly styles: StyleTable;
  readonly layerNames: string[];
  readonly entities: EntityBox[];
  private boxes: Map<string, EntityBox> | null = null;

  constructor(renderer: GLRenderer, doc: CadDocument, list: readonly Entity[], text: TextEngine, space: string, tolerance?: number, images?: ReadonlySet<string>, pdfPages?: ReadonlyMap<string, readonly [number, number]>, region?: RegionOptions) {
    const b = new SceneBuilder(doc, { text, tolerance, images, pdfPages, ...region });
    if (region) {
      const want = new Set(list);
      this.source = b.buildRegion(space, (_i, e) => want.has(e));
    } else {
      b.prepare(space);
      this.source = b.buildEntities(list);
    }
    this.styles = b.styles;
    this.layerNames = b.layers.map((l) => tableKey(l.name));
    this.entities = this.source.entities;
    this.gpu = renderer.upload(this.source);
  }

  styleData(layerOf: (key: string) => LayerState | undefined, dark: boolean, bg: number, lwDisplay: boolean, vpFrozen?: Set<string>, plot?: PlotStyle, block?: BlockProps): Float32Array {
    const layers = this.layerNames.map((n) => layerOf(n) ?? { name: n, rgb: 0, aci: 7, hasRgb: false, on: true, frozen: false, lineweight: -3, transparency: 255, plot: true });
    const frozen = vpFrozen ? new Set(this.layerNames.map((n, i) => (vpFrozen.has(n) ? i : -1)).filter((i) => i >= 0)) : undefined;
    return resolveStyles(this.styles, layers, { darkBackground: dark, backgroundRgb: bg, showLineweight: lwDisplay, defaultLineweight: 25, viewportFrozen: frozen, plot: plot ? { style: plot } : undefined, block });
  }

  boxOf(handle: string): EntityBox | undefined {
    this.boxes ??= new Map(this.entities.map((b) => [b.handle, b]));
    return this.boxes.get(handle);
  }

  /** 그래픽 문맥을 되찾은 뒤 다시 올린다(편집 덧그림·깊이 확대 세부 장면 — 408차) */
  reupload(renderer: GLRenderer): void {
    this.gpu = renderer.upload(this.source);
  }

  dispose(renderer: SceneRenderer): void {
    renderer.dispose(this.gpu);
  }
}

/** 배치의 용지 사각형(배치 공간 좌표)과 단위 */
export interface PaperInfo {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  /** 배치 단위 1이 용지에서 몇 mm인지(페이지 설정의 플롯 축척까지) */
  mmPerUnit: number;
  /** 인쇄 가능 영역 */
  printable?: [number, number, number, number];
}

export function paperInfo(layout: Layout, fallback: { minX: number; minY: number; maxX: number; maxY: number } | null): PaperInfo {
  const p = layout.plot;
  const unit = p.paperUnits === 0 ? 25.4 : 1;
  const lm = layout.limitsMin;
  const lx = layout.limitsMax;
  const turned = p.rotation === 1 || p.rotation === 3;
  const W = turned ? p.paperHeight : p.paperWidth;
  const H = turned ? p.paperWidth : p.paperHeight;
  /** 한계가 배치 단위 1 = mm인 용지와 같은 크기인가(AutoCAD가 저장한 배치) */
  const limitsFit = (mm: number) => lx.x - lm.x > 0 && lx.y - lm.y > 0 && Math.abs(lx.x - lm.x - W / mm) < (W / mm) * 0.02 && Math.abs(lx.y - lm.y - H / mm) < (H / mm) * 0.02;
  // 플롯 축척 a:b는 배치 단위 b를 용지 a에 놓는다: 1:2면 A3가 840 × 594(758차 — 전에는 늘 1:1이라 축척을 준 배치가 용지를 벗어났다).
  // 한계가 1:1 용지 크기로 저장돼 있으면 그대로 1:1
  const [a, b] = setupScale(p).split(':').map(Number);
  let mmPerUnit = a! > 0 && b! > 0 ? (unit * a!) / b! : unit;
  if (mmPerUnit !== unit && !limitsFit(mmPerUnit) && limitsFit(unit)) mmPerUnit = unit;
  let w = W / mmPerUnit;
  let h = H / mmPerUnit;
  // 여백(용지 매체 기준 mm) → 배치 방향
  const [pl, pb, pr, pt] = turnedMargins(p.margins, p.rotation).map((v) => v / mmPerUnit) as [number, number, number, number];
  let minX: number;
  let minY: number;
  if (w > 0 && h > 0) {
    // 배치의 원점은 인쇄 가능 영역의 구석에서 간격띄우기만큼 간 점이다
    const off = plotOffset(p);
    minX = -pl - off.x / mmPerUnit;
    minY = -pb - off.y / mmPerUnit;
    // 한계가 용지와 같은 크기면 한계를 쓴다(AutoCAD가 저장한 배치)
    if (limitsFit(mmPerUnit)) {
      minX = lm.x;
      minY = lm.y;
    }
  } else if (lx.x - lm.x > 0 && lx.y - lm.y > 0) {
    minX = lm.x;
    minY = lm.y;
    w = lx.x - lm.x;
    h = lx.y - lm.y;
  } else if (fallback) {
    const pad = Math.max(fallback.maxX - fallback.minX, fallback.maxY - fallback.minY) * 0.05;
    minX = fallback.minX - pad;
    minY = fallback.minY - pad;
    w = fallback.maxX - fallback.minX + pad * 2;
    h = fallback.maxY - fallback.minY + pad * 2;
  } else {
    minX = 0;
    minY = 0;
    w = 420;
    h = 297;
  }
  const info: PaperInfo = { minX, minY, maxX: minX + w, maxY: minY + h, mmPerUnit };
  if (pl || pb || pr || pt) info.printable = [minX + pl, minY + pb, minX + w - pr, minY + h - pt];
  return info;
}

/** 배치의 뷰포트(전체 용지 뷰포트 제외, 꺼진 것 제외) */
export function layoutViewports(doc: CadDocument, layout: Layout): ViewportEntity[] {
  const b = doc.blocks.get(tableKey(layout.blockName));
  if (!b) return [];
  const vps = b.entities.filter((e): e is ViewportEntity => e.type === 'VIEWPORT');
  if (!vps.length) return [];
  // 전체 용지 뷰포트: 배치의 viewport 핸들 또는 id 1(없으면 가장 앞)
  let overall = vps.find((v) => v.id === 1);
  if (!overall && layout.viewport) overall = vps.find((v) => v.handle === layout.viewport);
  if (!overall) overall = vps[0];
  // 496차: 나올 수 없는 틀·보기 값(±1E300 꼴)의 뷰포트는 그리지 않는다 — 배치 장면이 같은 판정으로 틀을 빼고 경고한다
  return vps.filter((v) => v !== overall && v.status !== 0 && !(v.flags & 0x20000) && v.width > 0 && v.height > 0 && v.viewHeight > 0 && viewportOk(v));
}

/**
 * 배치에 그림이 있는가: 도면 공간에 뷰포트 밖 객체(표제란 등)가 있거나, 뷰포트가 있고 모형에 그림이 있다.
 * 새 도면의 빈 Layout1처럼 아무것도 없는 배치는 빈 쪽이 되어 넣지 않는다
 * (DWG PDF 변환 — convert/pdf-make.ts; 713차부터 도면을 열 때의 탭도 이 셈으로 빈 배치를 거른다)
 */
export function layoutHasDrawing(doc: CadDocument, layout: Layout, modelDrawn: boolean): boolean {
  const block = doc.blocks.get(tableKey(layout.blockName));
  if (!block) return false;
  if (block.entities.some((e) => e.type !== 'VIEWPORT')) return true;
  return modelDrawn && layoutViewports(doc, layout).length > 0;
}

/** 뷰포트: 모형 → 종이 변환 정보 */
export interface ViewportXf {
  vp: ViewportEntity;
  /** 종이 단위 / 모형 단위 */
  k: number;
  /** 종이의 가로 방향이 모형에서 갖는 각(라디안) = −비틀림 각도(DXF 51) */
  twist: number;
  /** 뷰포트 중심에 오는 모형 점 */
  refX: number;
  refY: number;
  /** 동결 도면층 이름(대문자) */
  frozen: Set<string>;
  clip?: number[];
}

export function viewportXf(doc: CadDocument, vp: ViewportEntity): ViewportXf {
  const k = vp.height / vp.viewHeight;
  // 비틀림 각도(DXF 51)는 그림을 시계 반대 방향으로 돌린다: WCS → DCS는 +비틀림, DCS → WCS는 −비틀림(753차 — 전에는 반대라 비틀린 뷰포트의 그림이
  // 거꾸로 돌고, 뷰 중심도 다른 자리였다)
  const tw = vp.twistAngle ? -vp.twistAngle : 0;
  // DCS 중심(viewCenter)을 WCS로: target + R(−비틀림)·viewCenter
  const c = Math.cos(tw);
  const s = Math.sin(tw);
  const refX = vp.viewTarget.x + c * vp.viewCenter.x - s * vp.viewCenter.y;
  const refY = vp.viewTarget.y + s * vp.viewCenter.x + c * vp.viewCenter.y;
  const out: ViewportXf = { vp, k, twist: tw, refX, refY, frozen: new Set(vp.frozenLayers.map(tableKey)) };
  if (vp.clipBoundary) {
    const e = doc.entityIndex.get(vp.clipBoundary);
    const pts = e ? outlineOf(e) : null;
    if (pts && pts.length >= 6) out.clip = pts;
  }
  return out;
}

/** 뷰포트 자르기 경계 객체의 윤곽(종이 좌표, [x, y, …]) */
export function outlineOf(e: Entity): number[] | null {
  const tol = 0;
  switch (e.type) {
    case 'LWPOLYLINE': {
      const vs = lwVertices(e);
      const pts = bulgePolylinePoints(vs.map((v) => ({ x: v.x, y: v.y, bulge: v.bulge ?? 0 })), true, tol || polySize(vs.map((v) => [v.x, v.y])) * 1e-3);
      return pts;
    }
    case 'POLYLINE': {
      const vs = polyVertices(e).map((v) => ({ x: v.location.x, y: v.location.y, bulge: v.bulge ?? 0 }));
      return bulgePolylinePoints(vs, true, polySize(vs.map((v) => [v.x, v.y])) * 1e-3);
    }
    case 'CIRCLE':
      return circlePoints(e.center.x, e.center.y, e.radius, e.radius * 1e-3);
    case 'ELLIPSE': {
      const r = Math.hypot(e.majorAxis.x, e.majorAxis.y);
      return ellipsePoints(e.center.x, e.center.y, e.majorAxis.x, e.majorAxis.y, e.ratio, e.startParam, e.endParam, r * 1e-3);
    }
    case 'SPLINE': {
      const ctrl = splineCtrl(e);
      if (ctrl.length >= 2) {
        const pts3 = nurbsPoints(e.degree, e.knots, ctrl, e.weights, 1e-3 * polySize(ctrl.map((p) => [p.x, p.y])));
        const out: number[] = [];
        for (let i = 0; i + 2 < pts3.length; i += 3) out.push(pts3[i]!, pts3[i + 1]!);
        return out;
      }
      return splineFit(e).flatMap((p) => [p.x, p.y]);
    }
  }
  return null;
}

function polySize(pts: number[][]): number {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of pts) {
    minX = Math.min(minX, x!);
    maxX = Math.max(maxX, x!);
    minY = Math.min(minY, y!);
    maxY = Math.max(maxY, y!);
  }
  return Math.max(maxX - minX, maxY - minY, 1e-9);
}
