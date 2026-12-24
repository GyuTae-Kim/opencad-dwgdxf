/**
 * 객체 고르기: 범위 격자 색인 + 객체 형상과의 거리.
 * 형상은 메인 스레드에서 객체 하나씩 다시 만들어(장면 빌더) 캐시한다.
 */
import { type CadDocument, type Entity, tableKey } from '../core/model';
import { SceneBuilder } from '../render/build';
import type { DisplayList, EntityBox } from '../render/displaylist';
import { BoxList, GLYPH_STRIDE, SEG_STRIDE, TRI_STRIDE } from '../render/displaylist';
import type { TextEngine } from '../text/layout';
import type { OverlayGeom, Pt } from './view';
import { type SelShape, fenceHits, polygonHits } from '../edit/geom/selpoly';
import type { Mat } from '../geom/matrix';
import { blockStamp } from '../core/blockstamp';
import { clipFrameBox } from './clipframes';
import { type NearWork, boxesNear, nearOnly } from './neargeom';
import { type BlockProps, type LayerState, STYLE_FLAG_UNSEEN, resolveStyles } from '../render/styles';
import type { PdfSnapGeo } from '../edit/pdfsnap';
import { type EndlessLines, type Rect, cutEndless, endlessDistance, endlessIn, endlessOf } from './endless';

/** 참조 도면의 객체 하나와 목록 좌표로 옮기는 변환 */
export interface XrefPart {
  doc: CadDocument;
  e: Entity;
  m: Mat;
  /** 이 점이 보이는 자리인지(XCLIP 경계 안) */
  shows: (x: number, y: number) => boolean;
  /** 변환의 Z를 모른다(겹친 참조·블록 안의 참조) */
  flat: boolean;
  /** 참조 도면의 도면층의 지금 상태 */
  layers: LayersNow;
  /** 참조 도면의 도면층(표 열쇠)을 연 도면의 이름으로: `참조|도면층`, 도면층 0은 참조가 놓인 도면층(778차) */
  named?: (key: string) => string;
  /** 이 객체의 그림(PDF 밑그림)이 화면에 있다 */
  pictured: boolean;
}

/** PDF 밑그림 쪽의 객체 스냅 자료와 쪽의 크기(인치) */
export interface PdfSnaps {
  geo: PdfSnapGeo;
  size: readonly [number, number];
}

/** 화면의 도면층 상태(app/docstate.ts) */
export interface LiveLayers {
  /** 상태가 바뀔 때마다 오르는 수 */
  version(): number;
  layers: ReadonlyMap<string, LayerState>;
  /** 들어가 있는 배치 뷰포트에서 동결한 도면층의 이름 */
  vpFrozen(): readonly string[] | undefined;
}

/** 도면층(표 열쇠)의 지금 상태. 없는 도면층이면 undefined */
export type LayersNow = (key: string) => Pick<LayerState, 'on' | 'frozen'> | undefined;

/**
 * 블록 안의 객체 e가 보이면 e의 안쪽(도면층 0)이 따를 도면층, 숨었으면 null. holder는 e를 담은 참조의 도면층이다(맨 위면 '0').
 * 숨김 표시(동적 블록의 가시성), 동결 · 끔을 본다. 참조의 도면층을 끄면 그 안의 도면층 0 객체만 숨고, 동결하면 통째로 숨는다(761차)
 */
export function seenLayer(e: Entity, holder: string, layers: LayersNow): string | null {
  if (e.invisible) return null;
  const own = tableKey(e.layer);
  const key = own === '0' ? holder : own;
  const s = layers(key);
  return s && (s.frozen || (!s.on && e.type !== 'INSERT')) ? null : key;
}

/** 놓인 외부 참조 하나: 참조 도면의 모형 → 목록 좌표 */
export interface XrefWhole {
  doc: CadDocument;
  m: Mat;
  clipped: boolean;
  /** 참조 도면의 도면층(표 열쇠)의 지금 모습. 도면층 0은 참조가 놓인 도면층의 것 */
  layers: ReadonlyMap<string, LayerState>;
  /** ByBlock 객체가 따르는 것 */
  block: BlockProps;
  named: (key: string) => string;
}

/** 이은 외부 참조의 그림(app/refs.ts xrefPicks). 참조의 그림은 제 도면의 장면에 있어 이 고르기가 짓는 형상에는 없다 */
export interface XrefPicks {
  /** 객체가 담은 외부 참조의 보이는 그림. r을 주면 그 네모에 닿는 객체의 것만. 이은 외부 참조가 없으면 null */
  shape(handle: string, r?: Rect): OverlayGeom | null;
  /** 그 네모에 닿는 참조 도면의 객체들. 많아야 most개(주지 않으면 스냅의 몫) */
  parts(handle: string, r: Rect, most?: number): XrefPart[];
  /** 객체가 담은 이은 외부 참조들이 통째로 놓인 자리와 도면층의 지금 모습(783차 — 도면층 물량표). 겹친 참조도 하나씩 */
  whole?(handle: string): XrefWhole[];
  /** 참조의 꺾은선이 곡선에서 벗어날 수 있는 거리(목록 좌표) */
  curveTol(): number;
  /** 참조 도면의 끝없는 선이 그 네모를 지나는 참조들. 네모를 주지 않으면 끝없는 선이 보이는 참조 모두(767차) */
  endless?(r?: Rect): Iterable<string>;
  /** 도면층(표 열쇠) frozen을 동결한 배치 뷰포트로 본 그림(774차) */
  through?(frozen: ReadonlySet<string>): XrefPicks;
}

const around = (x: number, y: number, d: number): Rect => [x - d, y - d, x + d, y + d];

const NONE: [number, number] = [0, 0];

/** 글리프 k가 든 묶음의 번호(묶음은 번호의 차례로 이어진다) */
function runOf(runs: DisplayList['glyphs']['runs'], k: number): number {
  let [lo, hi] = [0, runs.length - 1];
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (runs[mid]!.start + runs[mid]!.count <= k) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** 표시 목록을 월드 좌표 선분 · 삼각형으로. only를 주면 그 객체의 것만(끝없는 선은 빼고), shown을 주면 그 스타일이 보이는 것만 */
export function expandDisplayList(dl: DisplayList, only?: EntityBox, shown?: (style: number) => boolean): OverlayGeom {
  const segs: number[] = [];
  const tris: number[] = [];
  for (const c of only ? (only.chunk === undefined ? [] : [dl.chunks[only.chunk]!]) : dl.chunks) {
    for (const [buf, [from, n]] of [
      [c.segs, only ? (only.seg ?? NONE) : [0, c.segCount]],
      [c.tsegs, only ? (only.tseg ?? NONE) : [0, c.tsegCount]],
    ] as [ArrayBuffer, [number, number]][]) {
      const f = new Float32Array(buf);
      const u = new Uint32Array(buf);
      for (let i = from; i < from + n; i++) {
        const o = i * SEG_STRIDE;
        if (shown && !shown(u[o + 5]!)) continue;
        segs.push(f[o]! + c.ox, f[o + 1]! + c.oy, f[o + 2]! + c.ox, f[o + 3]! + c.oy);
      }
    }
    for (const [buf, [from, n]] of [
      [c.tris, only ? (only.tri ?? NONE) : [0, c.triCount]],
      [c.ttris, only ? (only.ttri ?? NONE) : [0, c.ttriCount]],
    ] as [ArrayBuffer, [number, number]][]) {
      const f = new Float32Array(buf);
      const u = new Uint32Array(buf);
      for (let i = from * 3; i < (from + n) * 3; i++) {
        const o = i * TRI_STRIDE;
        if (shown && !shown(u[o + 3]!)) continue;
        tris.push(f[o]! + c.ox, f[o + 1]! + c.oy);
      }
    }
  }
  if (only && !only.glyphs?.length) return { segs, tris };
  const gs = dl.glyphs;
  const inst = new Float32Array(gs.instances);
  const put = (glyph: number, k: number): void => {
    const g = gs.glyphs[glyph]!;
    const o = k * GLYPH_STRIDE;
    if (shown && !shown(inst[o + 9]!)) return;
    const a = inst[o]!;
    const b = inst[o + 1]!;
    const c = inst[o + 2]!;
    const d = inst[o + 3]!;
    const e = inst[o + 4]! + inst[o + 5]!;
    const f = inst[o + 6]! + inst[o + 7]!;
    if (g.kind === 0) {
      const v = gs.fillVerts;
      for (let i = g.first; i < g.first + g.count; i++) {
        const x = v[i * 2]!;
        const y = v[i * 2 + 1]!;
        tris.push(a * x + c * y + e, b * x + d * y + f);
      }
    } else {
      const v = gs.strokeSegs;
      for (let i = g.first; i < g.first + g.count; i++) {
        const x0 = v[i * 4]!;
        const y0 = v[i * 4 + 1]!;
        const x1 = v[i * 4 + 2]!;
        const y1 = v[i * 4 + 3]!;
        segs.push(a * x0 + c * y0 + e, b * x0 + d * y0 + f, a * x1 + c * y1 + e, b * x1 + d * y1 + f);
      }
    }
  };
  // 객체 하나면 제 글리프만 본다(775차 — 전에는 도면의 글자를 모두 훑으며 제 것을 골랐다)
  if (only) for (const k of [...new Set(only.glyphs)].sort((a, b) => a - b)) put(gs.runs[runOf(gs.runs, k)]!.glyph, k);
  else for (const r of gs.runs) for (let k = r.start; k < r.start + r.count; k++) put(r.glyph, k);
  const endless = only ? [] : endlessOf(dl, shown);
  return endless.length ? { segs, tris, endless } : { segs, tris };
}

/** 그림 둘을 잇는다. 숨긴 테두리는 늘 뒤에 */
function join(g: OverlayGeom, x: OverlayGeom): OverlayGeom {
  const tris = (g.tris ?? []).concat(x.tris ?? []);
  const endless = (g.endless ?? []).concat(x.endless ?? []);
  const more = endless.length ? { endless } : {};
  return g.seen === undefined ? { segs: g.segs.concat(x.segs), tris, ...more } : { segs: g.segs.slice(0, g.seen).concat(x.segs, g.segs.slice(g.seen)), tris, seen: g.seen + x.segs.length, ...more };
}

/** 끝없는 선이 있는 객체의 상자: 창에 다 들어올 수 없고 어디서나 후보가 된다 */
const UNBOUND = { minX: -Infinity, minY: -Infinity, maxX: Infinity, maxY: Infinity };

/** 함께 외우는 뷰포트의 고르기 수(동결한 도면층의 목록마다 하나). 넘으면 가장 오래 쓰지 않은 것을 버린다 */
const VIEWS = 16;

/** 범위 상자 안을 눌러도 고르는 문자 종류 */
const TEXT_PICK_BY_BOX = new Set(['TEXT', 'MTEXT', 'ATTDEF']);

function distSeg(px: number, py: number, x0: number, y0: number, x1: number, y1: number): number {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - x0) * dx + (py - y0) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x0 + dx * t), py - (y0 + dy * t));
}

function inTri(px: number, py: number, t: number[], i: number): boolean {
  const ax = t[i]!;
  const ay = t[i + 1]!;
  const bx = t[i + 2]!;
  const by = t[i + 3]!;
  const cx = t[i + 4]!;
  const cy = t[i + 5]!;
  const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
  const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
  const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
  const neg = d1 < 0 || d2 < 0 || d3 < 0;
  const pos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(neg && pos);
}

/** 점들의 범위 상자 [minX, minY, maxX, maxY] */
function ptsBox(pts: readonly Pt[]): [number, number, number, number] {
  const r: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of pts) {
    if (p.x < r[0]) r[0] = p.x;
    if (p.y < r[1]) r[1] = p.y;
    if (p.x > r[2]) r[2] = p.x;
    if (p.y > r[3]) r[3] = p.y;
  }
  return r;
}

function segRect(x0: number, y0: number, x1: number, y1: number, r: [number, number, number, number]): boolean {
  // 리앙-바스키 자르기
  let t0 = 0;
  let t1 = 1;
  const dx = x1 - x0;
  const dy = y1 - y0;
  const clip = (p: number, q: number) => {
    if (p === 0) return q >= 0;
    const t = q / p;
    if (p < 0) {
      if (t > t1) return false;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return false;
      if (t < t1) t1 = t;
    }
    return true;
  };
  return clip(-dx, x0 - r[0]) && clip(dx, r[2] - x0) && clip(-dy, y0 - r[1]) && clip(dy, r[3] - y0);
}

export class Picker {
  /** 장면의 객체 상자(묶은 형식 — 범위는 형식 배열로 보고, 걸린 상자만 객체로 꺼낸다). 상자 번호가 곧 그리기 순서다 */
  readonly boxes: BoxList;
  /** 편집으로 지우거나 바뀐 기존 객체(고르지 않는다) */
  readonly exclude = new Set<string>();
  /** 편집으로 새로 생기거나 바뀐 객체의 범위 */
  extra: EntityBox[] = [];
  /** 편집으로 새로 생기거나 바뀐 객체의 끝없는 선 */
  extraLines: EndlessLines | null = null;
  private cell = 1;
  /** 범위 격자: 칸 (gx0 + cx, gy0 + cy)의 번호 k = cy·gw + cx, 그 칸의 상자 번호는 items[start[k] .. start[k + 1]) */
  private gx0 = 0;
  private gy0 = 0;
  private gw = 0;
  private gh = 0;
  private start = new Int32Array(1);
  private items = new Int32Array(0);
  /** 칸을 아주 많이 차지하는 큰 상자와 범위가 수가 아닌 상자 */
  private big = new Int32Array(0);
  private readonly cache = new Map<string, OverlayGeom>();
  private builder: SceneBuilder;

  constructor(
    private readonly doc: CadDocument,
    boxes: BoxList | readonly EntityBox[],
    text: TextEngine,
    private readonly space: string,
    /**
     * 이은 PDF 쪽(열쇠 → 폭 · 높이). 밑그림의 테두리를 화면과 같게 짓는다(765차 — 전에는 늘 자르기 경계뿐이라, 자르지 않은 밑그림은 보이는
     * 테두리를 눌러도 골라지지 않았고 $PDFFRAME 0으로 숨긴 경계에도 스냅이 걸렸다)
     */
    pdfPages?: ReadonlyMap<string, readonly [number, number]>,
    /** 이은 이미지 파일의 열쇠(766차 — 전에는 몰라서, 파일이 없을 때 그리는 대각선 둘이 고르기와 스냅에 남았다) */
    images?: ReadonlySet<string>,
    /**
     * 장면의 끝없는 선(구성선 · 광선). 도면의 범위에 들지 않아 상자가 없으므로 따로 본다(767차 — 전에는 화면에 보여도 고르기 · 스냅 · 자르기의
     * 후보가 되지 않았다)
     */
    private readonly lines?: EndlessLines,
  ) {
    this.builder = new SceneBuilder(doc, { text, hiddenFrames: true, ...(pdfPages ? { pdfPages } : {}), ...(images ? { images } : {}) });
    this.builder.prepare(space);
    this.boxes = boxes instanceof BoxList ? boxes : BoxList.from(boxes);
    this.buildGrid();
  }

  private buildGrid(): void {
    const n = this.boxes.length;
    const bb = this.boxes.bounds;
    const finite = (i: number) => Number.isFinite(bb[i * 4]! + bb[i * 4 + 1]! + bb[i * 4 + 2]! + bb[i * 4 + 3]!);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < n; i++) {
      if (!finite(i)) continue;
      const o = i * 4;
      if (bb[o]! < minX) minX = bb[o]!;
      if (bb[o + 1]! < minY) minY = bb[o + 1]!;
      if (bb[o + 2]! > maxX) maxX = bb[o + 2]!;
      if (bb[o + 3]! > maxY) maxY = bb[o + 3]!;
    }
    const span = Math.max(maxX - minX, maxY - minY, 1e-9);
    const cell = (this.cell = Number.isFinite(span) ? span / Math.max(8, Math.min(256, Math.sqrt(n) * 2)) : 1);
    if (Number.isFinite(minX)) {
      this.gx0 = Math.floor(minX / cell);
      this.gy0 = Math.floor(minY / cell);
      this.gw = Math.floor(maxX / cell) - this.gx0 + 1;
      this.gh = Math.floor(maxY / cell) - this.gy0 + 1;
    }
    const { gx0, gy0, gw, gh } = this;
    // 상자가 덮는 칸 범위. 아주 큰 객체와 범위가 수가 아닌 객체는 따로(big)
    const span4 = (i: number): [number, number, number, number] | null => {
      if (!finite(i)) return null;
      const o = i * 4;
      const x0 = Math.max(0, Math.floor(bb[o]! / cell) - gx0);
      const x1 = Math.min(gw - 1, Math.floor(bb[o + 2]! / cell) - gx0);
      const y0 = Math.max(0, Math.floor(bb[o + 1]! / cell) - gy0);
      const y1 = Math.min(gh - 1, Math.floor(bb[o + 3]! / cell) - gy0);
      return (x1 - x0 + 1) * (y1 - y0 + 1) > 4096 ? null : [x0, x1, y0, y1];
    };
    const start = new Int32Array(gw * gh + 1);
    let nbig = 0;
    for (let i = 0; i < n; i++) {
      const s = span4(i);
      if (!s) {
        nbig++;
        continue;
      }
      for (let y = s[2]; y <= s[3]; y++) for (let x = s[0]; x <= s[1]; x++) start[y * gw + x + 1]!++;
    }
    for (let k = 0; k < gw * gh; k++) start[k + 1]! += start[k]!;
    const items = new Int32Array(start[gw * gh]!);
    const fill = start.slice(0, gw * gh);
    const big = new Int32Array(nbig);
    nbig = 0;
    for (let i = 0; i < n; i++) {
      const s = span4(i);
      if (!s) {
        big[nbig++] = i;
        continue;
      }
      for (let y = s[2]; y <= s[3]; y++) for (let x = s[0]; x <= s[1]; x++) items[fill[y * gw + x]!++] = i;
    }
    this.start = start;
    this.items = items;
    this.big = big;
  }

  /** 상자 i가 점 (x, y)에서 tol 안인지 */
  private near(i: number, x: number, y: number, tol: number): boolean {
    const bb = this.boxes.bounds;
    const o = i * 4;
    return bb[o]! - tol <= x && bb[o + 2]! + tol >= x && bb[o + 1]! - tol <= y && bb[o + 3]! + tol >= y;
  }

  /** 상자 i가 사각형과 겹치는지 */
  private overlaps(i: number, r: readonly [number, number, number, number]): boolean {
    const bb = this.boxes.bounds;
    const o = i * 4;
    return !(bb[o + 2]! < r[0] || bb[o]! > r[2] || bb[o + 3]! < r[1] || bb[o + 1]! > r[3]);
  }

  /** 끝없는 선이 네모를 지나는 객체와 그 그리기 순서 */
  private linesIn(r: Rect): Map<string, number> {
    const out = new Map<string, number>();
    const cx = (r[0] + r[2]) / 2;
    const cy = (r[1] + r[3]) / 2;
    const half = Math.hypot(r[2] - r[0], r[3] - r[1]) / 2;
    const scan = (l: EndlessLines, extra: boolean) => {
      const x = l.xlines;
      for (let i = 0, k = 0; k < x.length; i++, k += 7) {
        const d = (cx - x[k]!) * x[k + 3]! - (cy - x[k + 1]!) * x[k + 2]!;
        // 방향의 길이는 1이다. 반올림으로 스친 선을 놓치지 않게 조금 넉넉히
        if (Math.abs(d) > half * 1.001 + 1e-9 * (1 + Math.abs(cx) + Math.abs(cy))) continue;
        const h = l.xlineHandles[i]!;
        if (!h || (!extra && this.exclude.has(h)) || !cutEndless(x, k, r)) continue;
        out.set(h, extra ? Number.MAX_SAFE_INTEGER : (l.xlineOrd?.[i] ?? this.boxes.length) - 0.5);
      }
    };
    if (this.lines) scan(this.lines, false);
    for (const h of this.xrefs?.endless?.(r) ?? []) {
      if (this.extra.some((b) => b.handle === h)) out.set(h, Number.MAX_SAFE_INTEGER);
      else if (!this.exclude.has(h)) out.set(h, this.boxes.indexOf(h));
    }
    if (this.extraLines) scan(this.extraLines, true);
    return out;
  }

  /** 숨긴 자르기 테두리의 상자($XCLIPFRAME 0일 때 처음 물으면 찾고, 편집하면 다시 찾는다)와 그때의 블록 판(core/blockstamp.ts) */
  private frames: { stamp: number; list: EntityBox[] } | null = null;

  /**
   * 숨긴 자르기 테두리의 상자가 네모와 겹치는 블록 참조. 장면의 상자는 그려진 것만 두르므로 테두리가 그보다 넓으면 후보가 되지 않았다
   * (772차 — 766차부터 숨긴 테두리도 골라지는데, 그림의 상자 밖에서는 눌러도 골라지지 않았다. 775차 — 블록 안의 참조에 걸린 테두리는 그대로였다)
   */
  private framesIn(r: Rect): EntityBox[] {
    if (this.doc.header.get('$XCLIPFRAME') !== 0) return [];
    const stamp = blockStamp(this.doc);
    if (this.frames?.stamp !== stamp)
      this.frames = {
        stamp,
        list: (this.doc.blocks.get(this.space)?.entities ?? []).flatMap((e): EntityBox[] => {
          const b = e.type === 'INSERT' ? clipFrameBox(this.doc, e) : null;
          return b ? [{ handle: e.handle, ...b }] : [];
        }),
      };
    return this.frames.list.filter((b) => !(b.maxX < r[0] || b.minX > r[2] || b.maxY < r[1] || b.minY > r[3]) && (!this.exclude.has(b.handle) || this.extra.some((x) => x.handle === b.handle)));
  }

  /** 점 근처(tol 안)의 후보와 그리기 순서(편집으로 생긴 객체는 맨 위). frames = 숨긴 테두리만 가까운 것도(고르기 — 스냅은 숨긴 테두리에 걸리지 않는다) */
  private hits(x: number, y: number, tol: number, frames = false): { b: EntityBox; ord: number }[] {
    this.sync();
    const out: { b: EntityBox; ord: number }[] = [];
    for (const i of this.baseCandidates(x, y, tol)) {
      if (!this.exclude.has(this.boxes.handle(i))) out.push({ b: this.boxes.at(i), ord: i });
    }
    for (const b of this.extra) if (b.minX - tol <= x && b.maxX + tol >= x && b.minY - tol <= y && b.maxY + tol >= y) out.push({ b, ord: Number.MAX_SAFE_INTEGER });
    const lines = this.linesIn(around(x, y, tol));
    if (lines.size) {
      for (const q of out) lines.delete(q.b.handle);
      for (const [handle, ord] of lines) out.push({ b: { handle, ...UNBOUND }, ord });
    }
    for (const b of frames ? this.framesIn(around(x, y, tol)) : [])
      if (!out.some((q) => q.b.handle === b.handle)) out.push({ b, ord: this.exclude.has(b.handle) ? Number.MAX_SAFE_INTEGER : this.boxes.indexOf(b.handle) });
    const { keep } = this;
    return this.hidden || keep ? out.filter((q) => this.visible(q.b.handle) && (!keep || keep(q.b.handle))) : out;
  }

  /**
   * 후보를 더 거르는 조건: 배치의 뷰포트로 본 모형에서 그 뷰포트가 동결한 도면층의 것을 뺀다(app/vpsnap.ts).
   * 767차 — 전에는 candidates만 갈아 끼워, 뷰포트에서 동결해 보이지 않는 객체가 누르기에는 잡혔다
   */
  keep: ((handle: string) => boolean) | null = null;

  /** 점 근처(tol 안)의 보이는 후보 */
  candidates(x: number, y: number, tol: number): EntityBox[] {
    return this.hits(x, y, tol).map((h) => h.b);
  }

  /**
   * 네모들 가운데 하나라도 상자가 닿는 보이는 객체(776차 — 빠른 측정이 커서에서 뻗는 반직선). 상자 나무로 찾는다: 커서를 움직일 때마다 도면의 상자를
   * 모두 훑지 않는다
   */
  touching(rects: readonly Rect[], work = this.work): string[] {
    this.sync();
    const out = new Set<string>();
    for (const r of rects) {
      for (const i of boxesNear(this.boxes, r, work)) {
        const h = this.boxes.handle(i);
        if (!this.exclude.has(h)) out.add(h);
      }
      for (const b of this.extra) if (!(b.maxX < r[0] || b.minX > r[2] || b.maxY < r[1] || b.minY > r[3])) out.add(b.handle);
      for (const h of this.linesIn(r).keys()) out.add(h);
    }
    const { keep } = this;
    return [...out].filter((h) => this.visible(h) && (!keep || keep(h)));
  }

  /** 사각형과 겹치는 고를 수 있는 상자(편집으로 생긴 객체와 끝없는 선이 지나는 객체 포함) */
  private inRect(r: readonly [number, number, number, number]): EntityBox[] {
    const out: EntityBox[] = [];
    for (let i = 0; i < this.boxes.length; i++) {
      if (this.overlaps(i, r) && !this.exclude.has(this.boxes.handle(i))) out.push(this.boxes.at(i));
    }
    for (const b of this.extra) if (!(b.maxX < r[0] || b.minX > r[2] || b.maxY < r[1] || b.minY > r[3])) out.push(b);
    const all = new Set([...(this.lines?.xlineHandles ?? []), ...(this.extraLines?.xlineHandles ?? []), ...(this.xrefs?.endless?.() ?? [])]);
    if (!all.size) return out;
    // 네모 안에 든 블록도 그 안의 끝없는 선은 밖으로 나간다. 숨은 도면층의 선은 세지 않는다
    const lines = this.linesIn(r);
    const shows = (h: string) => !!this.geometry(h).endless;
    for (const [i, b] of out.entries()) {
      lines.delete(b.handle);
      if (all.has(b.handle) && shows(b.handle)) out[i] = { ...b, ...UNBOUND };
    }
    for (const handle of lines.keys()) if (shows(handle)) out.push({ handle, ...UNBOUND });
    return out;
  }

  /** 배치 뷰포트로 본 고르기들(동결한 도면층의 목록마다 하나) */
  private readonly views = new Map<string, Picker>();
  /** 뷰포트로 본 고르기면 그 바탕과, 그 뷰포트에서 동결한 도면층 */
  private host: Picker | null = null;
  private frozenHere: ReadonlySet<string> | null = null;

  /**
   * 도면층(표 열쇠) frozen을 동결한 배치 뷰포트로 본 고르기(774차 검토). 객체 목록 · 상자 · 형상 빌더는 이것과 함께 쓰고, 도면층에 따라 달라지는
   * 것(블록 참조의 형상 · 외부 참조의 그림 · 보이는지)만 따로 외운다. 같은 목록이면 같은 것을 준다.
   * 전에는 맨 위 객체의 도면층만 걸러, 그 뷰포트에서 보이지 않는 객체가 블록과 외부 참조 안에서는 골라지고 스냅과 강조에 나왔다
   */
  through(frozen: ReadonlySet<string>): Picker {
    if (this.host) return this.host.through(frozen);
    const key = [...frozen].join('\n');
    let v = this.views.get(key);
    if (!v) {
      const view = (v = Object.create(this) as Picker);
      const names = new Set(frozen);
      Object.assign(view, {
        host: this,
        frozenHere: names,
        vpFrozen: names,
        hidden: names.size ? names : null,
        cache: new Map<string, OverlayGeom>(),
        frames: null,
        shown: null,
        seen: -1,
        keep: null,
        layers: (k: string) => view.layerNow(k),
        xrefs: this.xrefs?.through?.(names) ?? this.xrefs,
      });
    }
    // 마지막에 쓴 것이 뒤로 간다
    this.views.delete(key);
    this.views.set(key, v);
    if (this.views.size > VIEWS) this.views.delete(this.views.keys().next().value!);
    return v;
  }

  /** 편집 결과 반영: 바뀐 핸들의 형상 캐시를 지운다(뷰포트로 본 것도) */
  invalidate(handles: Iterable<string>): void {
    const list = [...handles];
    for (const v of [this, ...this.views.values()]) {
      v.frames = null;
      for (const h of list) v.cache.delete(h);
    }
  }

  /**
   * 블록 정의가 바뀌었다(752차): 형상을 모두 다시 짓는다. 표·치수의 그림은 블록에 있고 블록 참조도 정의를 따라 바뀐다 — 전에는 워커가 다시 그릴 때까지
   * 고른 표의 강조가 옛 글이었다
   */
  blocksEdited(): void {
    for (const v of [this, ...this.views.values()]) {
      v.frames = null;
      v.cache.clear();
    }
    this.builder.blocksEdited();
  }

  /** 점 근처 상자 번호(찾은 차례, 겹치지 않게) */
  private baseCandidates(x: number, y: number, tol: number): number[] {
    const out = new Set<number>();
    const x0 = Math.floor((x - tol) / this.cell);
    const x1 = Math.floor((x + tol) / this.cell);
    const y0 = Math.floor((y - tol) / this.cell);
    const y1 = Math.floor((y + tol) / this.cell);
    // 칸 번호가 2^52를 넘으면(원점에서 먼 아주 작은 도면을 크게 확대 — 379차) gx++·gy++가 늘지 않아 끝나지 않는다: 모든 상자를 본다(NaN도)
    const far = !(Math.max(Math.abs(x0), Math.abs(x1), Math.abs(y0), Math.abs(y1)) < 2 ** 52);
    if (far || (x1 - x0 + 1) * (y1 - y0 + 1) > 64) {
      for (let i = 0; i < this.boxes.length; i++) if (this.near(i, x, y, tol)) out.add(i);
    } else {
      const { gx0, gy0, gw, gh, start, items } = this;
      for (let gx = Math.max(x0, gx0); gx <= Math.min(x1, gx0 + gw - 1); gx++)
        for (let gy = Math.max(y0, gy0); gy <= Math.min(y1, gy0 + gh - 1); gy++) {
          const k = (gy - gy0) * gw + (gx - gx0);
          for (let j = start[k]!; j < start[k + 1]!; j++) {
            const i = items[j]!;
            if (this.near(i, x, y, tol)) out.add(i);
          }
        }
      for (const i of this.big) if (this.near(i, x, y, tol)) out.add(i);
    }
    return [...out];
  }

  /** 화면의 꺾은선이 곡선에서 벗어날 수 있는 거리(크게 확대하면 조준창보다 클 수 있다 — 756차 스냅) */
  get curveTol(): number {
    return Math.max(this.builder.curveTol, this.xrefs?.curveTol() ?? 0);
  }

  /** 이은 외부 참조의 그림(앱이 건다) */
  xrefs: XrefPicks | null = null;

  /**
   * PDF 밑그림의 객체 스냅 자료(앱이 건다 — 765차, app/pdfsnaps.ts). 부르면 그려진 쪽의 열쇠(pdfUnderlayKey)로 자료를 찾는 함수를 준다
   * (아직 읽는 중이거나 잡을 것이 없는 쪽은 null). 그려진 쪽이 하나도 없거나 PDFOSNAP을 껐으면 null이라 밑그림을 찾아다니지 않는다
   */
  underlays: (() => ((key: string) => PdfSnaps | null) | null) | null = null;

  /** 화면의 도면층 상태(앱이 건다). 없으면 문서의 도면층 표를 보고, 맨 위 객체는 거르지 않는다 */
  live: LiveLayers | null = null;
  /** 앞서 본 도면층 상태의 판과 뷰포트 동결 목록 */
  private seen = -1;
  private seenVp: readonly string[] | undefined;
  /** 끄거나 동결한 도면층(없으면 null) */
  private hidden: ReadonlySet<string> | null = null;
  /** 들어가 있는 뷰포트나 너머로 보는 뷰포트에서 동결한 도면층 */
  private vpFrozen: ReadonlySet<string> | null = null;
  /** 형상 빌더의 스타일마다 보이는지 */
  private shown: Float32Array | null = null;

  /** 도면층 상태가 바뀌었으면 외운 형상을 버린다 */
  private sync(): void {
    const l = this.live;
    if (!l) return;
    const vp = this.frozenHere ? undefined : l.vpFrozen();
    const now = l.version();
    if (now === this.seen && vp === this.seenVp) return;
    this.seen = now;
    this.seenVp = vp;
    this.shown = null;
    this.cache.clear();
    this.vpFrozen = this.frozenHere ?? (vp?.length ? new Set(vp.map(tableKey)) : null);
    const off = new Set(this.vpFrozen);
    for (const [k, s] of l.layers) if (!s.on || s.frozen) off.add(k);
    this.hidden = off.size ? off : null;
  }

  /** 도면층의 지금 상태 */
  readonly layers: LayersNow = (key) => this.layerNow(key);

  private layerNow(key: string): ReturnType<LayersNow> {
    this.sync();
    const l = this.doc.layers.get(key);
    const s = this.live?.layers.get(key) ?? (l && { on: !l.off, frozen: l.frozen });
    return this.vpFrozen?.has(key) ? { on: s?.on ?? true, frozen: true } : s;
  }

  /**
   * 화면에 보이는 객체인지. 끄거나 동결한 도면층의 것은 누르기 · 창 · 스냅에 잡히지 않는다(761차 — 전에는 보이지 않아도 잡혔다).
   * 도면층을 끈 블록 참조는 안쪽에 보이는 것이 있으면 보인다
   */
  private visible(handle: string): boolean {
    if (!this.hidden) return true;
    const e = this.doc.entityIndex.get(handle);
    if (!e || !this.hidden.has(tableKey(e.layer))) return true;
    if (e.type !== 'INSERT' || this.layers(tableKey(e.layer))?.frozen) return false;
    return [this.ownGeometry(handle), this.xrefs?.shape(handle)].some((g) => !!g && (g.segs.length > 0 || !!g.tris?.length || !!g.endless));
  }

  /**
   * 블록 참조에서 화면에 보이는 것만: 안쪽 객체의 도면층을 끄거나 동결했으면 뺀다(761차 — 전에는 보이지 않는 선에서도 블록이 골라지고
   * 강조 · 스냅에 나왔다)
   */
  private visibleStyles(): (style: number) => boolean {
    const n = this.builder.styles.size;
    if (!this.shown || this.shown.length < n * 8) {
      const states = this.builder.layers.slice();
      for (const [key, i] of this.builder.layerIndex) {
        const s = this.layers(key);
        if (s) states[i] = { ...states[i]!, on: s.on, frozen: s.frozen };
      }
      this.shown = resolveStyles(this.builder.styles, states, { darkBackground: false, backgroundRgb: 0xffffff, showLineweight: false, defaultLineweight: 25 });
    }
    const v = this.shown;
    return (s) => v[s * 8 + 5]! > 0;
  }

  /** 사각형과 겹치는 보이는 상자 */
  private seenIn(r: Rect): EntityBox[] {
    this.sync();
    const out = this.inRect(r);
    const frames = this.framesIn(r);
    if (frames.length) {
      const have = new Set(out.map((b) => b.handle));
      for (const b of frames) {
        const g = have.has(b.handle) ? null : this.ownGeometry(b.handle);
        if (!g || g.seen === undefined) continue;
        // 네모 밖에 그려진 것이 있으면 테두리만 안에 들었다고 안에 든 것이 아니다(775차)
        const o = this.box(b.handle);
        out.push(o ? { handle: b.handle, minX: Math.min(o.minX, b.minX), minY: Math.min(o.minY, b.minY), maxX: Math.max(o.maxX, b.maxX), maxY: Math.max(o.maxY, b.maxY) } : b);
      }
    }
    return this.hidden ? out.filter((b) => this.visible(b.handle)) : out;
  }

  /** 객체의 그림. 외부 참조는 이은 도면의 그림까지(조각이 아주 많으면 윤곽) */
  geometry(handle: string): OverlayGeom {
    return this.withXref(handle);
  }

  /** 본 상자와 선분의 수를 적을 곳(시험이 본다) */
  work: NearWork | undefined;

  /**
   * 객체의 그림 가운데 네모에 닿을 수 있는 선분과 삼각형(차례 그대로). 외부 참조는 그 네모에 닿는 객체만 편다. 775차 — 전에는 외부 참조가 아니면
   * 통째로 주어, 큰 블록 위에서 커서를 움직일 때마다 블록의 선분을 모두 훑었다
   */
  drawnNear(handle: string, r: Rect): OverlayGeom {
    return this.withXref(handle, r, true);
  }

  private withXref(handle: string, r?: Rect, near = false): OverlayGeom {
    const own = this.ownGeometry(handle);
    const x = this.xrefs?.shape(handle, r);
    let g = near && r ? nearOnly(own, r, this.work) : own;
    const whole = [own];
    if (r && own.endless) {
      const cut = { segs: endlessIn(own.endless, r) };
      g = join({ ...g, endless: undefined }, cut);
      if (x) whole.push(cut);
    }
    if (x) {
      g = !own.segs.length && !own.tris?.length && !own.endless ? { ...x } : join(g, x);
      whole.push(x);
    }
    return g === own || !r ? g : { ...g, whole };
  }

  /** 지은 그림을 편다. 설정으로 숨긴 테두리는 뒤로 모은다 */
  private expand(list: DisplayList, shown?: (style: number) => boolean): OverlayGeom {
    if (!this.builder.unseen) return expandDisplayList(list, undefined, shown);
    const specs = this.builder.styles.specs;
    const part = (unseen: boolean) => expandDisplayList(list, undefined, (s) => !!(specs[s]!.flags & STYLE_FLAG_UNSEEN) === unseen && (!shown || shown(s)));
    const [g, hid] = [part(false), part(true)];
    return hid.segs.length ? { ...g, segs: g.segs.concat(hid.segs), seen: g.segs.length } : g;
  }

  /** 네모 둘레에 그림이 있는 상자만: 외부 참조는 상자 안이어도 그 자리에 아무것도 없을 수 있다(그림이 없는 객체는 상자로 고른다) */
  private drawnIn(boxes: EntityBox[], r: Rect): EntityBox[] {
    const any = (g: OverlayGeom) => g.segs.length > 0 || !!g.tris?.length || (!!g.endless && endlessIn(g.endless, r).length > 0);
    return boxes.filter((b) => {
      const x = this.xrefs?.shape(b.handle, r);
      return !x || any(x) || any(this.ownGeometry(b.handle));
    });
  }

  /** 다각형 · 울타리 선택의 형상: 만나는지는 네모 둘레의 것만 보고, 모두 안에 들었는지는 통째로 본다 */
  private selShape(r: Rect): SelShape {
    return {
      whole: (h) => this.withXref(h, r),
      near: (h) => {
        const g = this.drawnNear(h, r);
        if (g.segs.length || g.tris?.length) return g;
        // 둘레에 아무것도 없는 것과 그림이 없는 객체(상자로 고른다)는 다르다
        const all = this.withXref(h, r);
        return all.segs.length || all.tris?.length ? null : all;
      },
    };
  }

  private ownGeometry(handle: string): OverlayGeom {
    this.sync();
    let g = this.cache.get(handle);
    if (!g) {
      const e = this.doc.entityIndex.get(handle);
      // 블록 참조가 아니면 형상은 도면층과 상관없다
      if (this.host && e?.type !== 'INSERT') return this.host.ownGeometry(handle);
      const list = e ? this.builder.buildEntities([e]) : null;
      g = list ? this.expand(list, e!.type === 'INSERT' ? this.visibleStyles() : undefined) : { segs: [], tris: [] };
      if (this.cache.size > 4000) this.cache.clear();
      this.cache.set(handle, g);
    }
    return g;
  }

  /** 문서에 아직 없는 객체(미리보기)의 형상 */
  geometryOf(list: Entity[]): OverlayGeom {
    try {
      return this.expand(this.builder.buildEntities(list));
    } catch {
      return { segs: [], tris: [] };
    }
  }

  /** 범위 상자가 사각형과 겹치는 객체(자르기·연장 경계 후보) */
  overlapping(r: [number, number, number, number]): string[] {
    return this.inRect(r).map((b) => b.handle);
  }

  /** 점에서 객체의 그림까지 거리. tol을 주면 외부 참조는 그 안의 것만 본다(더 멀면 Infinity) */
  distance(handle: string, x: number, y: number, tol = Infinity): number {
    // 문자는 글자 획 사이·윤곽 글꼴 조각을 받기 전에도 고를 수 있게 범위 상자 안이면 거리 0(AutoCAD처럼 글자 상자를 누르면 잡힌다)
    if (TEXT_PICK_BY_BOX.has(this.doc.entityIndex.get(handle)?.type ?? '')) {
      const b = this.box(handle);
      if (b && x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY) return 0;
    }
    const g = Number.isFinite(tol) ? this.drawnNear(handle, around(x, y, tol)) : this.geometry(handle);
    let best = Infinity;
    const s = g.segs;
    for (let i = 0; i + 3 < s.length; i += 4) {
      const d = distSeg(x, y, s[i]!, s[i + 1]!, s[i + 2]!, s[i + 3]!);
      if (d < best) best = d;
    }
    const t = g.tris ?? [];
    for (let i = 0; i + 5 < t.length; i += 6) if (inTri(x, y, t, i)) return 0;
    return g.endless ? Math.min(best, endlessDistance(g.endless, x, y)) : best;
  }

  /** 가장 가까운 객체 */
  pick(x: number, y: number, tol: number): string | null {
    let best: string | null = null;
    let bestD = Infinity;
    let bestOrder = -1;
    for (const { b, ord } of this.hits(x, y, tol, true)) {
      const d = this.distance(b.handle, x, y, tol);
      if (d > tol) continue;
      if (d < bestD - tol * 0.05 || (Math.abs(d - bestD) <= tol * 0.05 && ord > bestOrder)) {
        best = b.handle;
        bestD = d;
        bestOrder = ord;
      }
    }
    return best;
  }

  /** 허용 거리 안의 객체 모두(앞에 그린 것·가까운 것 먼저) — 선택 순환용 */
  pickAll(x: number, y: number, tol: number): string[] {
    const hits: { h: string; d: number; ord: number }[] = [];
    const seen = new Set<string>();
    for (const { b, ord } of this.hits(x, y, tol, true)) {
      if (seen.has(b.handle)) continue;
      const d = this.distance(b.handle, x, y, tol);
      if (d > tol) continue;
      seen.add(b.handle);
      hits.push({ h: b.handle, d, ord });
    }
    hits.sort((a, b) => (Math.abs(a.d - b.d) > tol * 0.05 ? a.d - b.d : b.ord - a.ord));
    return hits.map((x) => x.h);
  }

  /** 창 선택(window = 완전히 안, 아니면 걸침) */
  select(r: [number, number, number, number], crossing: boolean): string[] {
    const out: string[] = [];
    for (const b of this.seenIn(r)) {
      const inside = b.minX >= r[0] && b.maxX <= r[2] && b.minY >= r[1] && b.maxY <= r[3];
      if (inside) {
        out.push(b.handle);
        continue;
      }
      if (!crossing) continue;
      const g = this.drawnNear(b.handle, r);
      let hit = false;
      const s = g.segs;
      for (let i = 0; i + 3 < s.length && !hit; i += 4) hit = segRect(s[i]!, s[i + 1]!, s[i + 2]!, s[i + 3]!, r);
      const t = g.tris ?? [];
      for (let i = 0; i + 5 < t.length && !hit; i += 6) {
        for (let k = 0; k < 3 && !hit; k++) {
          const j = i + k * 2;
          const n = i + ((k + 1) % 3) * 2;
          hit = segRect(t[j]!, t[j + 1]!, t[n]!, t[n + 1]!, r);
        }
        if (!hit) hit = inTri(r[0], r[1], t, i);
      }
      if (hit) out.push(b.handle);
    }
    return out;
  }

  /** 다각형 선택(crossing이면 걸침 폴리곤 CP, 아니면 윈도우 폴리곤 WP). 다각형은 저절로 닫는다 */
  selectPolygon(poly: Pt[], crossing: boolean): string[] {
    // 다각형 안이거나 다각형과 만나는 상자는 다각형의 범위 상자와 겹친다
    const r = ptsBox(poly);
    return polygonHits(this.drawnIn(this.seenIn(r), r), this.selShape(r), poly, crossing);
  }

  /** 울타리 선택(F): 꺾은선과 만나는 객체 */
  selectFence(pts: Pt[]): string[] {
    const r = ptsBox(pts);
    return fenceHits(this.drawnIn(this.seenIn(r), r), this.selShape(r), pts);
  }

  entity(handle: string): Entity | undefined {
    return this.doc.entityIndex.get(handle);
  }

  /** 객체의 범위. 끝없는 선은 넣지 않는다(그것뿐인 객체는 없음) */
  box(handle: string): EntityBox | undefined {
    const x = this.extra.find((b) => b.handle === handle);
    if (x) return x;
    if (this.exclude.has(handle)) return undefined;
    const i = this.boxes.indexOf(handle);
    return i < 0 ? undefined : this.boxes.at(i);
  }

  /** 점 근처 선분들(스냅 교차점·근처점용). owners를 주면 선분마다 그 객체의 핸들을 같은 차례로 담는다(스냅 점의 Z) */
  segmentsNear(x: number, y: number, tol: number, limit = 4000, owners?: string[]): number[] {
    const out: number[] = [];
    for (const b of this.candidates(x, y, tol)) {
      const { segs: s, seen = s.length } = this.drawnNear(b.handle, around(x, y, tol));
      for (let i = 0; i + 3 < seen; i += 4) {
        if (distSeg(x, y, s[i]!, s[i + 1]!, s[i + 2]!, s[i + 3]!) <= tol) {
          out.push(s[i]!, s[i + 1]!, s[i + 2]!, s[i + 3]!);
          owners?.push(b.handle);
        }
        if (out.length > limit * 4) return out;
      }
    }
    return out;
  }

  /** 선택한 객체의 그립 위치 */
  static pointNear(a: Pt, b: Pt, tol: number): boolean {
    return Math.hypot(a.x - b.x, a.y - b.y) <= tol;
  }
}
