/**
 * 표시 목록: 화면에 그릴 선분과 삼각형을 공간 격자 묶음(chunk)으로 모은다.
 *
 * - 좌표는 묶음 원점 기준 float32다. 묶음은 객체 크기에 맞춘 격자 칸이라 원점이 가깝고,
 *   큰 좌표(예: 500000, 300000)에서도 확대했을 때 떨리지 않는다.
 * - depth = 그리기 순서(나중 객체일수록 작다). 채우기와 선을 따로 그려도 겹침 순서가 맞는다.
 * - 선분 1개 = [x0, y0, x1, y1, depth, style] 24바이트, 삼각형 정점 = [x, y, depth, style] 16바이트.
 */
import earcut from 'earcut';

export const SEG_STRIDE = 6; // 4바이트 단위
/** 묶은 상자 하나의 색인 수(PackedBoxes.ranges) */
const PACK = 11;
export const TRI_STRIDE = 4;

export class GrowBuffer {
  buf: ArrayBuffer;
  f32: Float32Array;
  u32: Uint32Array;
  /** 4바이트 단위 길이 */
  length = 0;

  constructor(initial = 1024) {
    this.buf = new ArrayBuffer(initial * 4);
    this.f32 = new Float32Array(this.buf);
    this.u32 = new Uint32Array(this.buf);
  }

  reserve(n: number): void {
    if (this.length + n <= this.f32.length) return;
    // 두 배로 모자라면 꼭 맞게(아주 큰 객체 하나를 옮길 때 크기를 두 배까지 남기지 않는다)
    const cap = Math.max(this.f32.length * 2, this.length + n);
    const nb = resized(this.buf, cap * 4, this.length * 4);
    this.buf = nb;
    this.f32 = new Float32Array(nb);
    this.u32 = new Uint32Array(nb);
  }

  /** 쓴 만큼으로 줄인 버퍼(전송용). 이 GrowBuffer는 더 쓰지 않는다 */
  take(): ArrayBuffer {
    return trimmed(this.buf, this.length * 4);
  }
}

/**
 * 버퍼 크기 바꾸기(앞 used 바이트를 옮긴다). ArrayBuffer.transfer(ES2024)가 있으면 그것으로 — 옛 버퍼를 기다리지 않고 바로 놓아 주어,
 * 수백 MB의 표시 목록을 만드는 동안 쓰레기 버퍼가 쌓여 V8이 바깥 메모리 때문에 큰 GC를 자주 하는 일을 줄인다.
 */
function resized(buf: ArrayBuffer, bytes: number, used: number): ArrayBuffer {
  const tr = (buf as ArrayBuffer & { transfer?: (len: number) => ArrayBuffer }).transfer;
  if (typeof tr === 'function') return tr.call(buf, bytes);
  if (bytes <= buf.byteLength) return buf.slice(0, bytes);
  const nb = new ArrayBuffer(bytes);
  new Uint8Array(nb).set(new Uint8Array(buf, 0, used));
  return nb;
}

/**
 * 앞 bytes바이트로 줄인 버퍼. 줄일 자리를 못 잡으면 남는 자리째 그대로 돌려준다.
 * 마감에서 메모리를 덜 쓰려는 일이라 실패해도 자료는 맞고, 버퍼를 쓰는 쪽은 길이가 아니라 개수를 본다
 */
function trimmed(buf: ArrayBuffer, bytes: number): ArrayBuffer {
  try {
    return resized(buf, bytes, bytes);
  } catch (err) {
    if (err instanceof RangeError) return buf;
    throw err;
  }
}

/** 임시 그림 쪽 하나의 요소 수 */
const TEMP_PAGE = 1 << 20;
/** 객체를 마치고도 놓지 않는 임시 그림 크기(요소 수) */
const TEMP_KEEP = 1 << 16;

/**
 * 객체 하나의 임시 그림(요소마다 double stride개 + 스타일). 작게 시작해 두 배로 늘고, 쪽 크기에 닿으면 새 쪽을 연다.
 * 블록을 펼친 객체 하나가 수천만 조각이 되어도 버퍼를 다시 옮기지 않아 남는 자리와 옛 버퍼가 쌓이지 않는다.
 */
class TempPieces {
  x: Float64Array;
  s: Uint32Array;
  /** 지금 쪽에 쓴 요소 수 */
  n = 0;
  /** 가득 찬 쪽들 */
  pages: { x: Float64Array; s: Uint32Array }[] = [];

  constructor(
    private readonly stride: number,
    private readonly small: number,
  ) {
    this.x = new Float64Array(stride * small);
    this.s = new Uint32Array(small);
  }

  /** 모든 쪽의 요소 수 */
  get count(): number {
    return this.pages.length * TEMP_PAGE + this.n;
  }

  get bytes(): number {
    return this.x.byteLength + this.s.byteLength + this.pages.length * TEMP_PAGE * (this.stride * 8 + 4);
  }

  /** 지금 쪽이 가득 찼다. 메모리가 모자라면 거짓(쓰던 자료는 그대로다) */
  grow(): boolean {
    const n = this.n;
    try {
      if (n < TEMP_PAGE) {
        const cap = Math.min(n * 2, TEMP_PAGE);
        // 좌표 버퍼는 옮기면(transfer) 되돌릴 수 없으므로 스타일 버퍼를 먼저 잡고 맨 끝에 옮긴다
        const s = new Uint32Array(cap);
        const x = new Float64Array(resized(this.x.buffer as ArrayBuffer, cap * this.stride * 8, n * this.stride * 8));
        s.set(this.s);
        this.x = x;
        this.s = s;
      } else {
        const x = new Float64Array(this.stride * TEMP_PAGE);
        const s = new Uint32Array(TEMP_PAGE);
        this.pages.push({ x: this.x, s: this.s });
        this.x = x;
        this.s = s;
        this.n = 0;
      }
      return true;
    } catch {
      return false;
    }
  }

  /** 객체를 마쳤다 */
  clear(): void {
    this.n = 0;
    if (this.pages.length) this.pages = [];
    if (this.s.length > TEMP_KEEP) {
      try {
        const x = new Float64Array(this.stride * this.small);
        const s = new Uint32Array(this.small);
        this.x = x;
        this.s = s;
      } catch {
        // 작은 버퍼를 못 잡으면 지금 버퍼를 계속 쓴다
      }
    }
  }
}

export interface ChunkData {
  key: string;
  ox: number;
  oy: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  /** 선분 [x0, y0, x1, y1, depth, style]×n */
  segs: ArrayBuffer;
  segCount: number;
  /** 삼각형 정점 [x, y, depth, style]×(3n) */
  tris: ArrayBuffer;
  triCount: number;
  /** 투명 스타일 */
  tsegs: ArrayBuffer;
  tsegCount: number;
  ttris: ArrayBuffer;
  ttriCount: number;
}

export interface EntityBox {
  handle: string;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  /** 이 객체의 그림이 든 묶음 번호와 범위([시작, 개수]) — 편집할 때 숨기는 데 쓴다. 그림이 없는 범위(개수 0)는 두지 않는다 */
  chunk?: number;
  seg?: [number, number];
  tseg?: [number, number];
  tri?: [number, number];
  ttri?: [number, number];
  /** 글리프 인스턴스 번호 */
  glyphs?: number[];
}

/**
 * 글리프 인스턴스: 같은 글자 모양은 한 번만 저장하고 글자마다 변환만 둔다.
 * 인스턴스 = [a, b, c, d, eHi, eLo, fHi, fLo, depth, style, 0, 0] (float32 12개)
 * e·f(이동)는 큰 좌표에서도 정밀하도록 hi + lo 두 float로 나눈다.
 */
export const GLYPH_STRIDE = 12;

/** 글리프 정의의 문자·전진 폭(있을 때만) */
function charOf(g: { ch?: string; adv?: number }): { ch?: string; adv?: number } {
  if (!g.ch) return {};
  return g.adv !== undefined ? { ch: g.ch, adv: g.adv } : { ch: g.ch };
}

export interface GlyphSet {
  /** 윤곽 글리프 삼각형 정점 [x, y, …](글리프 단위) */
  fillVerts: Float32Array;
  /** 단선 글리프 선분 [x0, y0, x1, y1, …] */
  strokeSegs: Float32Array;
  /** 글리프마다 범위: kind 0 = 윤곽(fillVerts 정점 범위), 1 = 단선(strokeSegs 선분 범위) */
  /** ch: 나타내는 문자, adv: 전진 폭(글리프 단위, PDF 숨은 문자의 글자 폭) */
  glyphs: { kind: 0 | 1; first: number; count: number; ch?: string; adv?: number }[];
  /** 글리프 번호 순으로 모은 인스턴스(불투명, 투명) */
  instances: ArrayBuffer;
  /** 글리프마다 [시작, 개수](instances 안) */
  runs: { glyph: number; start: number; count: number; transparent: boolean }[];
  instanceCount: number;
}

export interface DisplayList {
  chunks: ChunkData[];
  glyphs: GlyphSet;
  /** 최상위 객체마다 범위(선택·확대에 쓴다) */
  entities: EntityBox[];
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  /** 무한선(XLINE·RAY): 화면마다 잘라 그린다 [x, y, dx, dy, ray(0|1), depth, style] */
  xlines: number[];
  /** 무한선마다 객체 핸들 */
  xlineHandles: string[];
  /** 무한선마다 그 객체보다 먼저 그린 상자의 수(무한선뿐인 객체는 상자가 없어, 고르기가 겹친 것의 차례를 이 수로 안다 — 767차) */
  xlineOrd?: number[];
  /** 래스터 이미지(파일이 연결됐을 때만 그린다) */
  images?: ImageDraw[];
  /** 외부 참조 인스턴스(참조 파일을 연결했을 때 그 모형 장면을 이 변환으로 그린다) */
  xrefs?: XrefDraw[];
  /** 선종류 무늬(점선 등)를 입힌 객체가 있으면 참(PSLTSCALE용 뷰포트 장면이 필요한지) */
  dashed?: boolean;
  /** 형식 배열로 묶은 객체 상자(finish(true)일 때만, entities는 비어 있다 — 워커가 그대로 옮긴다) */
  packed?: PackedBoxes;
}

/** 외부 참조 하나: 참조 모형 좌표 → 이 공간 좌표 2D 아핀 [a, b, c, d, e, f] */
export interface XrefDraw {
  /** 외부 참조 블록 이름(대문자) */
  key: string;
  handle: string;
  m: [number, number, number, number, number, number];
  /** XCLIP 경계들(이 공간 좌표). 참조에 건 것과 그것을 담은 블록에 건 것 — 모두 겹친 곳만 보인다(760차) */
  clips?: number[][];
  /** 반전한 XCLIP 경계들: 안쪽을 가린다(763차 — 전에는 버려 참조가 통째로 보였다) */
  holes?: number[][];
  /** 숨길 때를 정하는 스타일: 블록과 같이 삽입 도면층(과 바깥 블록들의 도면층)을 동결했을 때만 숨는다(760차) */
  style: number;
  /** 삽입 도면층의 이름: 참조 도면의 도면층 0 객체가 따르는 도면층(760차) */
  layer?: string;
  by?: XrefBy;
}

/**
 * 참조를 부착한 객체의 특성(763차): 참조 도면의 ByBlock 객체가 보통 블록 안에서처럼 따른다. 도면층을 따르는 값은 그 도면층의 이름,
 * 부착한 객체도 ByBlock인데 담은 블록이 없으면 비운다
 */
export interface XrefBy {
  color?: { layer: string } | { aci: number } | { rgb: number };
  /** 1/100 mm, −3 = 기본값 */
  width?: { layer: string } | number;
  /** 0~255 */
  alpha?: { layer: string } | number;
  /** 푼 선종류 이름 */
  linetype: string;
}

/** 래스터 이미지 하나: 자르기 경계를 삼각형으로 나눈 정점 [x - ox, y - oy, u, v, …] */
export interface ImageDraw {
  /** 이미지 파일 열쇠(IMAGEDEF 파일 이름, 소문자) */
  key: string;
  handle: string;
  ox: number;
  oy: number;
  verts: Float32Array;
  depth: number;
  style: number;
  /** 0~100 */
  brightness: number;
  contrast: number;
  fade: number;
  transparent: boolean;
  /** 회색조로(PDF 언더레이 단색) */
  mono?: boolean;
  /** 어두운 배경이면 무채색을 뒤집는다(PDF 언더레이 배경에 맞춤) */
  adjust?: boolean;
}

class ChunkBuilder {
  readonly segs: GrowBuffer;
  // 삼각형(채우기)은 드물어 작게 시작한다(묶음이 수만 개일 때 빈 자리가 수백 MB가 되지 않게)
  readonly tris: GrowBuffer;
  readonly tsegs = new GrowBuffer(64);
  readonly ttris = new GrowBuffer(64);
  minX = Infinity;
  minY = Infinity;
  maxX = -Infinity;
  maxY = -Infinity;
  /** 미리 보기 조각으로 이미 보낸 길이(4바이트 단위): segs, tris, tsegs, ttris */
  readonly sent = new Int32Array(4);

  constructor(
    readonly key: string,
    readonly ox: number,
    readonly oy: number,
    /** 이 표시 목록에서 만든 순서 */
    readonly index: number,
    /** 객체 크기 단계(객체 크기 ≤ 2^level) */
    readonly level = 0,
    /** 객체 몇 개만 그리는 표시 목록(작게 시작한다) */
    small = false,
  ) {
    this.segs = new GrowBuffer(small ? 256 : 4096);
    this.tris = new GrowBuffer(small ? 64 : 256);
  }

  get size(): number {
    return this.segs.length / SEG_STRIDE + this.tris.length / TRI_STRIDE;
  }

  /** 잡고 있는 바이트 */
  get bytes(): number {
    return this.segs.buf.byteLength + this.tris.buf.byteLength + this.tsegs.buf.byteLength + this.ttris.buf.byteLength;
  }

  data(): ChunkData {
    return {
      key: this.key,
      ox: this.ox,
      oy: this.oy,
      minX: this.minX,
      minY: this.minY,
      maxX: this.maxX,
      maxY: this.maxY,
      segs: this.segs.take(),
      segCount: this.segs.length / SEG_STRIDE,
      tris: this.tris.take(),
      triCount: this.tris.length / TRI_STRIDE / 3,
      tsegs: this.tsegs.take(),
      tsegCount: this.tsegs.length / SEG_STRIDE,
      ttris: this.ttris.take(),
      ttriCount: this.ttris.length / TRI_STRIDE / 3,
    };
  }
}

const MAX_CHUNK = 1 << 20;

/** 미리 보기 화면(점진 빌드 조각에서 보이지 않을 것을 빼는 데 쓴다) */
export interface SnapshotView {
  /** 화면에 보일 수 있는 범위(도면 좌표) */
  rect?: readonly [number, number, number, number];
  /** 화면 픽셀 / 도면 단위 */
  pxPerUnit?: number;
  /** 이보다 작은 글자(픽셀)는 그리지 않는다(렌더러 기본 0.6) */
  minTextPx?: number;
}

/**
 * 객체(같은 깊이가 이어진 요소)마다 첫 요소만: 반 픽셀보다 작은 객체는 선분 하나로도 같은 한 점으로 보인다.
 * out이 없으면 개수(4바이트 단위)만 센다. depthAt: 요소 안 깊이 칸, stride: 요소 하나의 4바이트 칸 수.
 */
function firstPerEntity(g: GrowBuffer, from: number, stride: number, depthAt: number, out: ArrayBuffer | null, at: number, dx: number, dy: number): number {
  const f = g.f32;
  const u = g.u32;
  const end = g.length;
  let last = NaN;
  let w = 0;
  const dst = out ? new Float32Array(out) : null;
  const dstU = out ? new Uint32Array(out) : null;
  for (let e = from; e < end; e += stride) {
    const d = f[e + depthAt]!;
    if (d === last) continue;
    last = d;
    if (dst && dstU) {
      const o = at + w;
      for (let q = 0; q < stride; q++) dstU[o + q] = u[e + q]!;
      if (stride === SEG_STRIDE) {
        dst[o] = f[e]! + dx;
        dst[o + 1] = f[e + 1]! + dy;
        dst[o + 2] = f[e + 2]! + dx;
        dst[o + 3] = f[e + 3]! + dy;
      } else
        for (let v = 0; v < stride; v += TRI_STRIDE) {
          dst[o + v] = f[e + v]! + dx;
          dst[o + v + 1] = f[e + v + 1]! + dy;
        }
    }
    w += stride;
  }
  return w;
}

/** 선분에서 네모 안에 든 부분 [x0, y0, x1, y1]. 만나지 않으면 null. 안에 든 끝점은 그대로 둔다 */
function segmentInBox(x0: number, y0: number, x1: number, y1: number, b: readonly [number, number, number, number]): [number, number, number, number] | null {
  const dx = x1 - x0;
  const dy = y1 - y0;
  let a = 0;
  let c = 1;
  for (const [p, q] of [
    [-dx, x0 - b[0]],
    [dx, b[2] - x0],
    [-dy, y0 - b[1]],
    [dy, b[3] - y0],
  ] as const) {
    if (p === 0) {
      if (q < 0) return null;
    } else if (p < 0) a = Math.max(a, q / p);
    else c = Math.min(c, q / p);
  }
  if (a > c) return null;
  return [a > 0 ? x0 + dx * a : x0, a > 0 ? y0 + dy * a : y0, c < 1 ? x0 + dx * c : x1, c < 1 ? y0 + dy * c : y1];
}

/**
 * 객체 하나의 그림을 임시로 모았다가(월드 좌표, double) 범위가 정해지면 알맞은 묶음에 넣는다.
 * 수백만 객체에서도 객체마다 작은 JS 배열·객체를 만들지 않게 임시 그림과 글리프 인스턴스는 형식 배열에 둔다.
 */
export class DisplayListBuilder {
  /** 묶음 열쇠 → live 자리(level마다 ix·iy 수 열쇠, 아주 큰 칸 번호는 문자열 열쇠) */
  private readonly levelSlots = new Map<number, Map<number, number>>();
  private readonly strSlots = new Map<string, number>();
  /** 열쇠마다 지금 채우는 묶음(열쇠를 처음 만든 순서) */
  private readonly live: ChunkBuilder[] = [];
  private readonly done: ChunkBuilder[] = [];
  private chunkCount = 0;
  /**
   * 객체 상자(형식 배열에 모은다 — 수백만 객체에도 상자 객체를 만들지 않는다): 핸들, [minX, minY, maxX, maxY],
   * [묶음(-1 없음), seg 시작, 개수, tseg 시작, 개수, tri 시작, 개수, ttri 시작, 개수, 글리프 시작, 개수](PackedBoxes와 같은 꼴)
   */
  private readonly boxHandles: string[] = [];
  private boxB: Float64Array;
  private boxR: Int32Array;
  private boxN = 0;
  readonly xlines: number[] = [];
  readonly xlineHandles: string[] = [];
  private readonly xlineOrd: number[] = [];
  // 객체 하나의 임시 그림(월드 좌표, double): 선분 [x0, y0, x1, y1, depth], 삼각형 [x, y, depth]×3
  private readonly tempSegs: TempPieces;
  private readonly tempTris: TempPieces;
  /** 스타일별 투명 여부(0 모름, 1 불투명, 2 투명) — 한 번 만드는 동안 바뀌지 않는다 */
  private transp = new Uint8Array(256);
  private depth = 0;
  // 글리프
  private readonly glyphIds = new Map<object, number>();
  private readonly glyphDefs: { kind: 0 | 1; data: Float32Array; ch?: string; adv?: number }[] = [];
  /** 글리프 인스턴스(들어온 순서): [a, b, c, d, e, f, depth, style](double), 글리프 번호, 투명, 주인 상자 번호 */
  private instF: Float64Array;
  private instG: Int32Array;
  private instT: Uint8Array;
  private instO: Int32Array;
  private instN = 0;
  /** 객체가 끝나 주인이 정해진 인스턴스 수 */
  private instDone = 0;
  private minX = Infinity;
  private minY = Infinity;
  private maxX = -Infinity;
  private maxY = -Infinity;
  totalMinX = Infinity;
  totalMinY = Infinity;
  totalMaxX = -Infinity;
  totalMaxY = -Infinity;

  /**
   * small: 객체 몇 개만 그리는 표시 목록(선택 강조·고르기 형상·미리 보기 — 88차). 처음 자리를 작게 잡는다.
   * 전에는 객체 하나를 그릴 때마다 상자·글리프·임시 그림·묶음 버퍼 약 180KB를 0으로 채워 잡아, 3천 개를 하나씩 그리면 약 540MB를 잡았다 놓았다
   */
  constructor(
    private readonly transparent: (style: number) => boolean,
    private readonly small = false,
    focus?: readonly [number, number, number, number],
  ) {
    if (focus) {
      const w = (focus[2] - focus[0]) / 10;
      const h = (focus[3] - focus[1]) / 10;
      this.frame = { box: [focus[0] - w, focus[1] - h, focus[2] + w, focus[3] + h], ox: (focus[0] + focus[2]) / 2, oy: (focus[1] + focus[3]) / 2 };
    }
    const boxes = small ? 16 : 1024;
    this.boxB = new Float64Array(4 * boxes);
    this.boxR = new Int32Array(PACK * boxes);
    const inst = small ? 16 : 1024;
    this.instF = new Float64Array(8 * inst);
    this.instG = new Int32Array(inst);
    this.instT = new Uint8Array(inst);
    this.instO = new Int32Array(inst);
    this.tempSegs = new TempPieces(5, small ? 64 : 256);
    this.tempTris = new TempPieces(9, small ? 16 : 64);
  }

  /**
   * 확대해 보는 네모의 세부 장면(757차): 선분은 네모(가장자리의 굵은 선 끝이 보이지 않게 10분의 1 넓힘)에 걸친 데만 담고 묶음 원점은 모두 네모 가운데.
   * 보통 묶음은 원점이 객체 크기의 128배까지 떨어져, 1000짜리 선의 끝이 0.004까지 반올림된다(확대하면 몇 픽셀)
   */
  private readonly frame: { box: [number, number, number, number]; ox: number; oy: number } | null = null;

  /** 끝난 객체들이 그린 선분·삼각형 수 */
  private drawnDone = 0;
  /** 조각이 되지 않고 지나간 일: 자르기로 빠지거나 좌표가 유한하지 않은 조각, 자르기 경계를 훑은 변, 구성선·이미지·외부 참조 */
  private idle = 0;
  /** 497차: 지금 객체가 유한하지 않은 좌표의 조각·글리프를 버렸다(상자를 키우지 않으므로 dropIfBeyond가 따로 본다) */
  private nonFinite = false;
  /** 묶음이 잡은 바이트와, 지금까지 잡은 바이트(묶음 + 임시 그림)의 최댓값 */
  private chunkBytes = 0;
  private peak = 0;
  /** 임시 그림을 더 늘리지 못했다(메모리 부족). 이 객체는 빠진다. 객체가 끝날 때까지 다시 늘리지 않는다 */
  full = false;

  /** 지금까지 그린 조각 수(선분 + 삼각형 + 글리프) — 장면 한도가 본다(core/limits.ts) */
  get drawn(): number {
    return this.drawnDone + this.tempSegs.count + this.tempTris.count + this.instN;
  }

  /** 그린 조각과 조각이 되지 못한 일의 합 — 블록 펼침 한도가 본다 */
  get effort(): number {
    return this.drawn + this.idle;
  }

  /** 조각을 내지 않고 든 일을 더한다(해치 무늬, 선종류 무늬) */
  addWork(n: number): void {
    this.idle += n;
  }

  /** 임시 그림·글리프 버퍼가 잡은 바이트 */
  private get tempBytes(): number {
    return this.tempSegs.bytes + this.tempTris.bytes + this.instF.byteLength + this.instG.byteLength + this.instT.byteLength + this.instO.byteLength;
  }

  /** 만드는 동안 잡은 바이트의 최댓값(묶음 + 임시 그림) */
  get peakBytes(): number {
    return Math.max(this.peak, this.chunkBytes + this.tempBytes);
  }

  setDepth(d: number): void {
    this.depth = d;
  }

  private grow(x: number, y: number): void {
    if (x < this.minX) this.minX = x;
    if (x > this.maxX) this.maxX = x;
    if (y < this.minY) this.minY = y;
    if (y > this.maxY) this.maxY = y;
  }

  private isTransparent(style: number): boolean {
    let t = this.transp;
    if (style >= t.length) {
      let n = t.length * 2;
      while (n <= style) n *= 2;
      try {
        const nt = new Uint8Array(n);
        nt.set(t);
        this.transp = t = nt;
      } catch {
        // 값만 기억하지 못한다
        return this.transparent(style);
      }
    }
    let v = t[style]!;
    if (v === 0) t[style] = v = this.transparent(style) ? 2 : 1;
    return v === 2;
  }

  // -------------------------------------------------------------------------
  // 자르기(XCLIP): 블록 참조를 펼치는 동안 경계 다각형 안(반전이면 밖)만 남긴다
  // -------------------------------------------------------------------------

  private clips: Clip[] = [];

  /** 월드 좌표 다각형 [x, y, …]으로 자르기 시작 */
  pushClip(poly: number[], inverted = false): void {
    if (poly.length < 6) return;
    this.clips.push(clipOf(poly, inverted));
    this.clipEdges += poly.length >> 1;
  }

  popClip(): void {
    const c = this.clips.pop();
    if (c) this.clipEdges -= c.poly.length >> 1;
  }

  private inside(x: number, y: number): boolean {
    for (const c of this.clips) if (pointInPolygon(x, y, c.poly) === c.inverted) return false;
    return true;
  }

  /** 지금 걸린 자르기 경계의 변 수 */
  private clipEdges = 0;

  segment(x0: number, y0: number, x1: number, y1: number, style: number): void {
    if (!Number.isFinite(x0 + y0 + x1 + y1)) {
      this.idle++;
      this.nonFinite = true;
      return;
    }
    if (this.clips.length) {
      // 조각 하나마다 경계의 변을 모두 훑는다
      this.idle += this.clipEdges >> 3;
      const n0 = this.tempSegs.count;
      this.clippedSegment(x0, y0, x1, y1, style);
      if (this.tempSegs.count === n0) this.idle++;
      return;
    }
    this.rawSegment(x0, y0, x1, y1, style);
  }

  /** 모든 경계와의 교점으로 나눠 가운데가 안에 있는 조각만 */
  private clippedSegment(x0: number, y0: number, x1: number, y1: number, style: number): void {
    const ts = [0, 1];
    for (const c of this.clips) segmentPolygonParams(x0, y0, x1, y1, c.poly, ts);
    ts.sort((a, b) => a - b);
    const dx = x1 - x0;
    const dy = y1 - y0;
    let open = -1;
    for (let i = 0; i + 1 < ts.length; i++) {
      const ta = ts[i]!;
      const tb = ts[i + 1]!;
      if (tb - ta < 1e-12) continue;
      const tm = (ta + tb) / 2;
      const ins = this.inside(x0 + dx * tm, y0 + dy * tm);
      if (ins && open < 0) open = ta;
      if (!ins && open >= 0) {
        this.rawSegment(x0 + dx * open, y0 + dy * open, x0 + dx * ta, y0 + dy * ta, style);
        open = -1;
      }
    }
    if (open >= 0) this.rawSegment(x0 + dx * open, y0 + dy * open, x1, y1, style);
    // 점(길이 0)
    if (dx === 0 && dy === 0 && this.inside(x0, y0)) this.rawSegment(x0, y0, x1, y1, style);
  }

  /** 임시 그림이 가득 찼다. 메모리가 모자라면 이 객체가 끝날 때까지 다시 늘리지 않는다 */
  private growTemp(t: TempPieces): boolean {
    if (!this.full && t.grow()) return true;
    this.full = true;
    this.idle++;
    return false;
  }

  private rawSegment(x0: number, y0: number, x1: number, y1: number, style: number): void {
    if (this.frame) {
      const q = segmentInBox(x0, y0, x1, y1, this.frame.box);
      if (!q) {
        this.idle++;
        return;
      }
      [x0, y0, x1, y1] = q;
    }
    const t = this.tempSegs;
    if (t.n === t.s.length && !this.growTemp(t)) return;
    const n = t.n;
    const sx = t.x;
    const k = n * 5;
    sx[k] = x0;
    sx[k + 1] = y0;
    sx[k + 2] = x1;
    sx[k + 3] = y1;
    sx[k + 4] = this.depth;
    t.s[n] = style;
    t.n = n + 1;
    this.grow(x0, y0);
    this.grow(x1, y1);
  }

  /** 꺾은선 [x, y, …] */
  polyline(pts: ArrayLike<number>, closed: boolean, style: number): void {
    const n = pts.length >> 1;
    for (let i = 0; i + 1 < n; i++) this.segment(pts[i * 2]!, pts[i * 2 + 1]!, pts[i * 2 + 2]!, pts[i * 2 + 3]!, style);
    if (closed && n > 2) this.segment(pts[(n - 1) * 2]!, pts[(n - 1) * 2 + 1]!, pts[0]!, pts[1]!, style);
  }

  triangle(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, style: number): void {
    if (!Number.isFinite(x0 + y0 + x1 + y1 + x2 + y2)) {
      this.idle++;
      this.nonFinite = true;
      return;
    }
    if (this.clips.length) {
      this.idle += this.clipEdges >> 3;
      const n0 = this.tempTris.count;
      // 부채꼴로 다시 나눈다: (0, i, i+1)
      for (const pg of clipPieces([x0, y0, x1, y1, x2, y2], this.clips)) for (let i = 1; i + 1 < pg.length / 2; i++) this.rawTriangle(pg[0]!, pg[1]!, pg[i * 2]!, pg[i * 2 + 1]!, pg[i * 2 + 2]!, pg[i * 2 + 3]!, style);
      if (this.tempTris.count === n0) this.idle++;
      return;
    }
    this.rawTriangle(x0, y0, x1, y1, x2, y2, style);
  }

  private rawTriangle(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, style: number): void {
    const t = this.tempTris;
    if (t.n === t.s.length && !this.growTemp(t)) return;
    const n = t.n;
    const d = this.depth;
    const tx = t.x;
    const k = n * 9;
    tx[k] = x0;
    tx[k + 1] = y0;
    tx[k + 2] = d;
    tx[k + 3] = x1;
    tx[k + 4] = y1;
    tx[k + 5] = d;
    tx[k + 6] = x2;
    tx[k + 7] = y2;
    tx[k + 8] = d;
    t.s[n] = style;
    t.n = n + 1;
    this.grow(x0, y0);
    this.grow(x1, y1);
    this.grow(x2, y2);
  }

  /** 삼각형 목록 [x0,y0,x1,y1,x2,y2,…] */
  triangles(xy: ArrayLike<number>, style: number): void {
    for (let i = 0; i + 5 < xy.length; i += 6) this.triangle(xy[i]!, xy[i + 1]!, xy[i + 2]!, xy[i + 3]!, xy[i + 4]!, xy[i + 5]!, style);
  }

  /**
   * 글리프 하나. key = 글리프 모양 객체(같은 모양이면 같은 객체), data = 삼각형 정점 또는 선분,
   * m = 글리프 → 월드 2D 아핀, bbox = 글리프 범위.
   */
  glyph(key: object, kind: 0 | 1, data: Float32Array, m: readonly number[], bbox: readonly [number, number, number, number], style: number): void {
    let g = this.glyphIds.get(key);
    if (g === undefined) {
      g = this.glyphDefs.length;
      const k = key as { ch?: string | null; advance?: number };
      const ch = k.ch;
      this.glyphDefs.push(ch ? { kind, data, ch, ...(typeof k.advance === 'number' && Number.isFinite(k.advance) ? { adv: k.advance } : {}) } : { kind, data });
      this.glyphIds.set(key, g);
    }
    const a = m[0]!;
    const b = m[1]!;
    const c = m[2]!;
    const d = m[3]!;
    const e = m[4]!;
    const f = m[5]!;
    if (!Number.isFinite(a + b + c + d + e + f)) {
      this.idle++;
      this.nonFinite = true;
      return;
    }
    if (this.clips.length) {
      // 글자는 가운데가 경계 안에 있을 때만
      const mx = (bbox[0] + bbox[2]) / 2;
      const my = (bbox[1] + bbox[3]) / 2;
      this.idle += this.clipEdges >> 3;
      if (!this.inside(a * mx + c * my + e, b * mx + d * my + f)) {
        this.idle++;
        return;
      }
    }
    // 글리프 하나는 선분 하나보다 메모리를 세 배쯤 쓰고 끝까지 남는다(core/limits.ts)
    this.idle += 2;
    const n = this.instN;
    if (n === this.instG.length && !this.growInstances()) return;
    const F = this.instF;
    const o = n * 8;
    F[o] = a;
    F[o + 1] = b;
    F[o + 2] = c;
    F[o + 3] = d;
    F[o + 4] = e;
    F[o + 5] = f;
    F[o + 6] = this.depth;
    F[o + 7] = style;
    this.instG[n] = g;
    this.instT[n] = this.isTransparent(style) ? 1 : 0;
    this.instN = n + 1;
    const x0 = bbox[0];
    const y0 = bbox[1];
    const x1 = bbox[2];
    const y1 = bbox[3];
    this.grow(a * x0 + c * y0 + e, b * x0 + d * y0 + f);
    this.grow(a * x1 + c * y0 + e, b * x1 + d * y0 + f);
    this.grow(a * x1 + c * y1 + e, b * x1 + d * y1 + f);
    this.grow(a * x0 + c * y1 + e, b * x0 + d * y1 + f);
  }

  /** 글리프 인스턴스 버퍼를 두 배로. 네 버퍼를 함께 바꾼다: 되돌릴 수 없는 옮기기(transfer)는 나머지를 모두 잡은 뒤 맨 끝에 한다 */
  private growInstances(): boolean {
    if (this.full) return false;
    const n = this.instN;
    const cap = n * 2;
    try {
      const G = new Int32Array(cap);
      const T = new Uint8Array(cap);
      const O = new Int32Array(cap);
      const F = new Float64Array(resized(this.instF.buffer as ArrayBuffer, cap * 64, n * 64));
      G.set(this.instG);
      T.set(this.instT);
      O.set(this.instO);
      this.instF = F;
      this.instG = G;
      this.instT = T;
      this.instO = O;
      return true;
    } catch (err) {
      if (!(err instanceof RangeError)) throw err;
      this.full = true;
      return false;
    }
  }

  private images: ImageDraw[] = [];
  /** 선종류 무늬를 입혔는지 */
  dashed = false;

  /** 이미지 삼각형을 걸린 경계 안만 남긴다(760차 — 전에는 자른 블록 안의 이미지가 경계 밖까지 나왔다). UV는 삼각형 안에서 고르게 바뀐다 */
  private clipImage(tris: number[]): number[] {
    const out: number[] = [];
    for (let i = 0; i + 11 < tris.length; i += 12) {
      const [ax, ay, au, av, bx, by, bu, bv, cx, cy, cu, cv] = tris.slice(i, i + 12) as [number, number, number, number, number, number, number, number, number, number, number, number];
      const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (!det) continue;
      const at = (x: number, y: number) => {
        const s = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / det;
        const t = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / det;
        return [x, y, au + (bu - au) * s + (cu - au) * t, av + (bv - av) * s + (cv - av) * t];
      };
      this.idle += this.clipEdges >> 3;
      for (const pg of clipPieces([ax, ay, bx, by, cx, cy], this.clips))
        for (let k = 1; k + 1 < pg.length / 2; k++) out.push(...at(pg[0]!, pg[1]!), ...at(pg[k * 2]!, pg[k * 2 + 1]!), ...at(pg[k * 2 + 2]!, pg[k * 2 + 3]!));
    }
    return out;
  }

  /** 래스터 이미지(월드 좌표 [x, y, u, v, …] 삼각형) */
  image(key: string, tris: number[], style: number, opt: { brightness: number; contrast: number; fade: number; transparent: boolean; mono?: boolean; adjust?: boolean }): void {
    if (this.clips.length) tris = this.clipImage(tris);
    if (tris.length < 12) return;
    this.idle += 1 + (tris.length >> 2);
    const ox = tris[0]!;
    const oy = tris[1]!;
    let v: Float32Array;
    try {
      v = new Float32Array(tris.length);
    } catch (err) {
      if (!(err instanceof RangeError)) throw err;
      this.full = true;
      return;
    }
    for (let i = 0; i + 3 < tris.length; i += 4) {
      v[i] = tris[i]! - ox;
      v[i + 1] = tris[i + 1]! - oy;
      v[i + 2] = tris[i + 2]!;
      v[i + 3] = tris[i + 3]!;
      this.grow(tris[i]!, tris[i + 1]!);
    }
    this.images.push({ key, handle: '', ox, oy, verts: v, depth: this.depth, style, ...opt });
    this.pendingImages.push(this.images[this.images.length - 1]!);
  }

  private pendingImages: ImageDraw[] = [];
  private xrefs: XrefDraw[] = [];
  private pendingXrefs: XrefDraw[] = [];

  /** 외부 참조 인스턴스(지금 걸린 자르기 경계와 함께). 범위는 참조 쪽 범위를 모르므로 삽입점만 넣는다(파일을 이으면 app/refs.ts가 셈한다) */
  xref(key: string, m: XrefDraw['m'], style: number, layer?: string, by?: XrefBy): void {
    const d: XrefDraw = { key, handle: '', m, style, layer, by };
    // 경계의 점은 참조마다 베끼지 않고 함께 쓴다
    const at = (inverted: boolean) => this.clips.filter((c) => c.inverted === inverted).map((c) => c.poly);
    if (this.clips.some((c) => !c.inverted)) d.clips = at(false);
    if (this.clips.some((c) => c.inverted)) d.holes = at(true);
    // 인스턴스 하나가 객체와 행렬로 약 220바이트를 끝까지 잡는다(core/limits.ts PEAK_BYTES_PER_WORK. 칸 방문 1과 합쳐 조각 3개 몫)
    this.idle += 2;
    this.xrefs.push(d);
    this.pendingXrefs.push(d);
    this.grow(m[4], m[5]);
  }

  xline(x: number, y: number, dx: number, dy: number, ray: boolean, style: number): void {
    if (this.clips.length) return this.clippedXline(x, y, dx, dy, ray, style);
    this.idle++;
    this.xlines.push(x, y, dx, dy, ray ? 1 : 0, this.depth, style);
  }

  /**
   * 자르기 안의 구성선·광선: 경계들의 상자를 넉넉히 덮는 선분으로 바꿔 자른다. 경계가 모두 반전한 것이면 마지막 경계 밖은 끝없이 보이므로 그쪽은
   * 광선으로 남긴다(767차 — 전에는 반전한 경계에서도 선분으로 끊겨 멀리서는 보이지 않았다)
   */
  private clippedXline(x: number, y: number, dx: number, dy: number, ray: boolean, style: number): void {
    let L = 0;
    for (const { bbox: b } of this.clips) L = Math.max(L, Math.hypot(b[2] - b[0], b[3] - b[1]) + Math.hypot(x - b[0], y - b[1]) + 1);
    const n = Math.hypot(dx, dy) || 1;
    const ux = dx / n;
    const uy = dy / n;
    const from = ray ? 0 : -L;
    const cut = (a: number, b: number) => this.segment(x + ux * a, y + uy * a, x + ux * b, y + uy * b, style);
    if (this.clips.some((c) => !c.inverted)) return cut(from, L);
    const ts: number[] = [];
    for (const c of this.clips) segmentPolygonParams(x + ux * from, y + uy * from, x + ux * L, y + uy * L, c.poly, ts);
    const at = (t: number) => from + (L - from) * t;
    const out = (s: number, sign: number, half: boolean) => this.xlines.push(x + ux * s, y + uy * s, ux * sign, uy * sign, half ? 1 : 0, this.depth, style);
    this.idle++;
    if (!ts.length) return void out(0, 1, ray);
    let lo = Infinity;
    let hi = -Infinity;
    for (const t of ts) {
      lo = Math.min(lo, at(t));
      hi = Math.max(hi, at(t));
    }
    if (ray) cut(0, lo);
    else out(lo, -1, true);
    if (hi > lo) cut(lo, hi);
    out(hi, 1, true);
  }

  /** 지금 객체의 글리프 인스턴스에 주인 상자(번호, 없으면 -1)를 정한다 */
  private ownInstances(box: number): void {
    for (let i = this.instDone; i < this.instN; i++) this.instO[i] = box;
    this.instDone = this.instN;
  }

  /** 객체 크기 단계와 칸에 맞는 묶음(가득 찼으면 새 묶음) */
  private chunkFor(level: number, ix: number, iy: number, cell: number): ChunkBuilder {
    const LIM = 33554432; // 2^25: ix·2^26 + iy가 double로 정확하다
    let slot: number | undefined;
    let lm: Map<number, number> | undefined;
    let nk = 0;
    let sk = '';
    if (ix > -LIM && ix < LIM && iy > -LIM && iy < LIM) {
      lm = this.levelSlots.get(level);
      if (!lm) this.levelSlots.set(level, (lm = new Map()));
      nk = ix * 67108864 + iy;
      slot = lm.get(nk);
    } else {
      sk = `${level}:${ix}:${iy}`;
      slot = this.strSlots.get(sk);
    }
    let ch = slot === undefined ? undefined : this.live[slot];
    if (!ch || ch.size > MAX_CHUNK) {
      // 새 묶음을 잡은 뒤에 옛 묶음을 넘긴다(못 잡으면 아무것도 바뀌지 않는다)
      const fresh = new ChunkBuilder(`${level}:${ix}:${iy}`, this.frame?.ox ?? (ix + 0.5) * cell, this.frame?.oy ?? (iy + 0.5) * cell, this.chunkCount, level, this.small);
      this.chunkCount++;
      if (ch) this.done.push(ch);
      ch = fresh;
      this.chunkBytes += ch.bytes;
      if (slot === undefined) {
        slot = this.live.length;
        this.live.push(ch);
        if (lm) lm.set(nk, slot);
        else this.strSlots.set(sk, slot);
      } else this.live[slot] = ch;
    }
    return ch;
  }

  /** 임시 그림의 투명 조각 수 */
  private transparentIn(t: TempPieces): number {
    let n = this.countTransparent(t.s, t.n);
    for (const p of t.pages) n += this.countTransparent(p.s, TEMP_PAGE);
    return n;
  }

  /**
   * 지금까지 모은 그림을 한 객체로 마감한다. 메모리가 모자라 넣지 못하면 이 객체만 빼고 거짓을 돌려준다.
   * 자리(상자, 묶음, 묶음의 버퍼 네 개)를 모두 잡은 뒤에 옮기므로 객체는 전부 들어가거나 전부 빠진다.
   */
  endEntity(handle: string): boolean {
    if (!this.full) {
      try {
        this.commitEntity(handle);
        return true;
      } catch (err) {
        if (!(err instanceof RangeError)) throw err;
      }
    }
    this.dropEntity();
    return false;
  }

  /**
   * 494차: 지금 객체의 범위에 |값| > max인 좌표가 있으면 그 객체가 넣은 것을 모두 빼고 참(그린 것이 없거나 모두 안이면 거짓 — 그대로 둔다).
   * 유한하지만 나올 수 없는 좌표·크기(±1E300 꼴 원 중심·반지름·글 높이·선 끝점 — 조각은 유한한 값만 거른다)의 객체는
   * 범위를 1E300까지 키워 줌 맞춤이 멀쩡한 객체까지 한 점으로 만들었다. 모든 종류가 같은 상자를 키우므로 객체를 마감할 때 한 번 본다.
   * 497차: 유한하지 않은 좌표(DWG 이진이 그대로 읽는 ±무한·NaN)는 조각이 조용히 버려 상자를 키우지 않으므로 그 객체가 버린 적이 있는지도 본다
   * (선·원·글이 경고 없이 사라지고 폴리선은 그 변만 경고 없이 빠졌다)
   */
  dropIfBeyond(max: number): boolean {
    if (!this.nonFinite && this.minX >= -max && this.minY >= -max && this.maxX <= max && this.maxY <= max && this.xlinesWithin(max)) return false;
    this.dropEntity();
    return true;
  }

  /** 496차: 지금 객체의 무한선(XLINE·RAY)은 상자를 키우지 않으므로 지나는 점을 따로 본다(±1E300이면 화면이 자른 선의 길이가 0 — 경고 없이 사라졌다) */
  private xlinesWithin(max: number): boolean {
    const xl = this.xlines;
    for (let i = this.xlineHandles.length * 7; i + 1 < xl.length; i += 7) if (!(Math.abs(xl[i]!) <= max && Math.abs(xl[i + 1]!) <= max)) return false;
    return true;
  }

  private commitEntity(handle: string): void {
    const boxed = !!handle && this.minX <= this.maxX;
    if (boxed) this.reserveBox();
    const ns = this.tempSegs.count;
    const nt = this.tempTris.count;
    if (ns === 0 && nt === 0) {
      // 이미지·외부 참조만 있는 객체도 범위를 남긴다
      const other = this.instN > this.instDone || this.pendingImages.length > 0 || this.pendingXrefs.length > 0;
      this.ownEntity(handle);
      this.ownInstances(other ? this.recordEntity(handle) : -1);
      this.resetEntity();
      return;
    }
    const w = this.maxX - this.minX;
    const h = this.maxY - this.minY;
    const size = Math.max(w, h, 1e-9);
    const level = Math.ceil(Math.log2(size));
    const cell = Math.pow(2, level + 8);
    const cx = (this.minX + this.maxX) / 2;
    const cy = (this.minY + this.maxY) / 2;
    const ch = this.chunkFor(level, Math.floor(cx / cell), Math.floor(cy / cell), cell);
    const chBytes = ch.bytes;
    const seg0 = ch.segs.length / SEG_STRIDE;
    const tseg0 = ch.tsegs.length / SEG_STRIDE;
    const tri0 = ch.tris.length / TRI_STRIDE / 3;
    const ttri0 = ch.ttris.length / TRI_STRIDE / 3;
    const segsTr = ns ? this.transparentIn(this.tempSegs) : 0;
    const trisTr = nt ? this.transparentIn(this.tempTris) : 0;
    try {
      if (ns > segsTr) ch.segs.reserve((ns - segsTr) * SEG_STRIDE);
      if (segsTr) ch.tsegs.reserve(segsTr * SEG_STRIDE);
      if (nt > trisTr) ch.tris.reserve((nt - trisTr) * TRI_STRIDE * 3);
      if (trisTr) ch.ttris.reserve(trisTr * TRI_STRIDE * 3);
    } finally {
      this.chunkBytes += ch.bytes - chBytes;
    }
    // 임시 그림과 묶음이 함께 있는 지금이 가장 많이 잡은 때다
    this.peak = Math.max(this.peak, this.chunkBytes + this.tempBytes);
    // 여기부터는 메모리를 잡지 않는다
    if (ns) {
      const t = this.tempSegs;
      for (const p of t.pages) this.moveSegs(p.x, p.s, TEMP_PAGE, ch, segsTr > 0);
      this.moveSegs(t.x, t.s, t.n, ch, segsTr > 0);
    }
    if (nt) {
      const t = this.tempTris;
      for (const p of t.pages) this.moveTris(p.x, p.s, TEMP_PAGE, ch, trisTr > 0);
      this.moveTris(t.x, t.s, t.n, ch, trisTr > 0);
    }
    this.ownEntity(handle);
    if (this.minX < ch.minX) ch.minX = this.minX;
    if (this.minY < ch.minY) ch.minY = this.minY;
    if (this.maxX > ch.maxX) ch.maxX = this.maxX;
    if (this.maxY > ch.maxY) ch.maxY = this.maxY;
    const box = this.recordEntity(handle);
    if (box >= 0) {
      // 개수 0인 범위는 상자를 풀 때 두지 않는다
      const R = this.boxR;
      const r = box * PACK;
      // 마칠 때 묶음 번호(만든 순서 → 목록 순서)로 바꾼다
      R[r] = ch.index;
      R[r + 1] = seg0;
      R[r + 2] = ch.segs.length / SEG_STRIDE - seg0;
      R[r + 3] = tseg0;
      R[r + 4] = ch.tsegs.length / SEG_STRIDE - tseg0;
      R[r + 5] = tri0;
      R[r + 6] = ch.tris.length / TRI_STRIDE / 3 - tri0;
      R[r + 7] = ttri0;
      R[r + 8] = ch.ttris.length / TRI_STRIDE / 3 - ttri0;
    }
    this.ownInstances(box);
    this.resetEntity();
  }

  /** 지금 객체의 이미지·외부 참조·구성선에 핸들을 적는다 */
  private ownEntity(handle: string): void {
    if (this.pendingImages.length) {
      for (const im of this.pendingImages) im.handle = handle;
      this.pendingImages = [];
    }
    if (this.pendingXrefs.length) {
      for (const x of this.pendingXrefs) x.handle = handle;
      this.pendingXrefs = [];
    }
    while (this.xlineHandles.length < this.xlines.length / 7) {
      this.xlineHandles.push(handle);
      this.xlineOrd.push(this.boxN);
    }
  }

  private countTransparent(s: Uint32Array, n: number): number {
    let c = 0;
    for (let i = 0; i < n; i++) if (this.isTransparent(s[i]!)) c++;
    return c;
  }

  /** 임시 선분 쪽 하나를 묶음에 옮긴다(자리는 이미 잡았다) */
  private moveSegs(sx: Float64Array, ss: Uint32Array, n: number, ch: ChunkBuilder, anyTransparent: boolean): void {
    const ox = ch.ox;
    const oy = ch.oy;
    for (let i = 0; i < n; i++) {
      const style = ss[i]!;
      const b = anyTransparent && this.isTransparent(style) ? ch.tsegs : ch.segs;
      const f32 = b.f32;
      const o = b.length;
      const k = i * 5;
      f32[o] = sx[k]! - ox;
      f32[o + 1] = sx[k + 1]! - oy;
      f32[o + 2] = sx[k + 2]! - ox;
      f32[o + 3] = sx[k + 3]! - oy;
      f32[o + 4] = sx[k + 4]!;
      b.u32[o + 5] = style;
      b.length = o + SEG_STRIDE;
    }
  }

  /** 임시 삼각형 쪽 하나를 묶음에 옮긴다(자리는 이미 잡았다) */
  private moveTris(tx: Float64Array, ts: Uint32Array, n: number, ch: ChunkBuilder, anyTransparent: boolean): void {
    const ox = ch.ox;
    const oy = ch.oy;
    for (let i = 0; i < n; i++) {
      const style = ts[i]!;
      const b = anyTransparent && this.isTransparent(style) ? ch.ttris : ch.tris;
      const f32 = b.f32;
      const u32 = b.u32;
      for (let v = 0; v < 3; v++) {
        const o = b.length;
        const k = i * 9 + v * 3;
        f32[o] = tx[k]! - ox;
        f32[o + 1] = tx[k + 1]! - oy;
        f32[o + 2] = tx[k + 2]!;
        u32[o + 3] = style;
        b.length = o + TRI_STRIDE;
      }
    }
  }

  /** 상자 하나의 자리: 두 배로(늘린 자리는 0). 범위 버퍼는 옮기면 되돌릴 수 없으므로 번호 버퍼를 먼저 잡고 맨 끝에 옮긴다 */
  private reserveBox(): void {
    const i = this.boxN;
    if ((i + 1) * 4 <= this.boxB.length) return;
    const R = new Int32Array(this.boxR.length * 2);
    const B = new Float64Array(resized(this.boxB.buffer as ArrayBuffer, this.boxB.byteLength * 2, i * 32));
    R.set(this.boxR);
    this.boxB = B;
    this.boxR = R;
  }

  /** 지금 객체의 상자를 남기고 번호를 돌려준다(범위가 없거나 핸들이 없으면 -1). 자리는 reserveBox가 잡았다 */
  private recordEntity(handle: string): number {
    if (!(this.minX <= this.maxX)) return -1;
    if (this.minX < this.totalMinX) this.totalMinX = this.minX;
    if (this.minY < this.totalMinY) this.totalMinY = this.minY;
    if (this.maxX > this.totalMaxX) this.totalMaxX = this.maxX;
    if (this.maxY > this.totalMaxY) this.totalMaxY = this.maxY;
    if (!handle) return -1;
    const i = this.boxN;
    const B = this.boxB;
    const o = i * 4;
    B[o] = this.minX;
    B[o + 1] = this.minY;
    B[o + 2] = this.maxX;
    B[o + 3] = this.maxY;
    this.boxR[i * PACK] = -1;
    this.boxHandles.push(handle);
    this.boxN = i + 1;
    return i;
  }

  /** 마감에서 메모리가 모자라 글리프를 묶지 못했다. 글자만 빠지고 선과 면은 그대로다 */
  glyphsDropped = false;

  /** 글리프 인스턴스를 묶고 임시 저장소를 놓아 준다. 묶을 자리를 못 잡으면 글리프만 뺀다 */
  private finishGlyphs(): GlyphSet {
    let set: GlyphSet;
    try {
      set = this.packGlyphs();
    } catch (err) {
      if (!(err instanceof RangeError)) throw err;
      this.glyphsDropped = true;
      // 상자가 세던 글리프를 지운다
      const R = this.boxR;
      for (let b = 0; b < this.boxN; b++) R[b * PACK + 9] = R[b * PACK + 10] = 0;
      set = { fillVerts: new Float32Array(0), strokeSegs: new Float32Array(0), glyphs: [], instances: new ArrayBuffer(0), runs: [], instanceCount: 0 };
    }
    this.instF = new Float64Array(0);
    this.instG = new Int32Array(0);
    this.instT = new Uint8Array(0);
    this.instO = new Int32Array(0);
    this.instN = this.instDone = 0;
    return set;
  }

  /**
   * 글리프 인스턴스를 글리프별로 모은다(처음 나온 글리프 순서로 불투명 묶음들, 그다음 같은 순서로 투명 묶음들).
   * 들어온 순서를 지키는 셈 정렬이라 수백만 개도 JS 배열 없이 한 번에 옮긴다.
   */
  private packGlyphs(): GlyphSet {
    let nFill = 0;
    let nStroke = 0;
    for (const g of this.glyphDefs) {
      if (g.kind === 0) nFill += g.data.length;
      else nStroke += g.data.length;
    }
    const fillVerts = new Float32Array(nFill);
    const strokeSegs = new Float32Array(nStroke);
    const glyphs: GlyphSet['glyphs'] = [];
    let fo = 0;
    let so = 0;
    for (const g of this.glyphDefs) {
      if (g.kind === 0) {
        fillVerts.set(g.data, fo);
        glyphs.push({ kind: 0, first: fo / 2, count: g.data.length / 2, ...charOf(g) });
        fo += g.data.length;
      } else {
        strokeSegs.set(g.data, so);
        glyphs.push({ kind: 1, first: so / 4, count: g.data.length / 4, ...charOf(g) });
        so += g.data.length;
      }
    }
    const n = this.instDone;
    const nG = this.glyphDefs.length;
    const cO = new Int32Array(nG);
    const cT = new Int32Array(nG);
    const seen = new Uint8Array(nG);
    const order: number[] = [];
    const G = this.instG;
    const T = this.instT;
    for (let i = 0; i < n; i++) {
      const g = G[i]!;
      if (!seen[g]) {
        seen[g] = 1;
        order.push(g);
      }
      if (T[i]) cT[g] = cT[g]! + 1;
      else cO[g] = cO[g]! + 1;
    }
    const runs: GlyphSet['runs'] = [];
    let k = 0;
    // 묶음마다 다음에 쓸 자리
    const atO = new Int32Array(nG);
    const atT = new Int32Array(nG);
    for (const g of order)
      if (cO[g]) {
        atO[g] = k;
        runs.push({ glyph: g, start: k, count: cO[g]!, transparent: false });
        k += cO[g]!;
      }
    for (const g of order)
      if (cT[g]) {
        atT[g] = k;
        runs.push({ glyph: g, start: k, count: cT[g]!, transparent: true });
        k += cT[g]!;
      }
    const buf = new ArrayBuffer(k * GLYPH_STRIDE * 4);
    const f = new Float32Array(buf);
    const ownerAt = new Int32Array(k);
    const F = this.instF;
    const O = this.instO;
    for (let i = 0; i < n; i++) {
      const g = G[i]!;
      let pos: number;
      if (T[i]) {
        pos = atT[g]!;
        atT[g] = pos + 1;
      } else {
        pos = atO[g]!;
        atO[g] = pos + 1;
      }
      const o = pos * GLYPH_STRIDE;
      const s = i * 8;
      f[o] = F[s]!;
      f[o + 1] = F[s + 1]!;
      f[o + 2] = F[s + 2]!;
      f[o + 3] = F[s + 3]!;
      const e = F[s + 4]!;
      const ff = F[s + 5]!;
      const eh = Math.fround(e);
      const fh = Math.fround(ff);
      f[o + 4] = eh;
      f[o + 5] = e - eh;
      f[o + 6] = fh;
      f[o + 7] = ff - fh;
      f[o + 8] = F[s + 6]!;
      f[o + 9] = F[s + 7]!;
      ownerAt[pos] = O[i]!;
    }
    // 상자마다 인스턴스 번호(작은 번호부터): 상자별 개수 → 시작 → 채우기
    const R = this.boxR;
    const nb = this.boxN;
    let total = 0;
    for (let p = 0; p < k; p++) {
      const ow = ownerAt[p]!;
      if (ow >= 0) {
        R[ow * PACK + 10] = R[ow * PACK + 10]! + 1;
        total++;
      }
    }
    let at = 0;
    for (let b = 0; b < nb; b++) {
      const r = b * PACK;
      R[r + 9] = at;
      at += R[r + 10]!;
    }
    const glyphOf = new Int32Array(total);
    const fill = new Int32Array(nb);
    for (let p = 0; p < k; p++) {
      const ow = ownerAt[p]!;
      if (ow >= 0) {
        glyphOf[R[ow * PACK + 9]! + fill[ow]!] = p;
        fill[ow] = fill[ow]! + 1;
      }
    }
    this.boxGlyphs = glyphOf;
    return { fillVerts, strokeSegs, glyphs, instances: buf, runs, instanceCount: k };
  }

  /** 메모리가 모자라 지금 객체를 넣지 못했을 때: 그 객체가 넣은 것을 모두 뺀다(한 일은 그대로 센다) */
  private dropEntity(): void {
    this.images.length -= this.pendingImages.length;
    this.pendingImages = [];
    this.xrefs.length -= this.pendingXrefs.length;
    this.pendingXrefs = [];
    this.xlines.length = this.xlineHandles.length * 7;
    this.idle += this.instN - this.instDone;
    this.instN = this.instDone;
    this.resetEntity();
  }

  private resetEntity(): void {
    this.drawnDone += this.tempSegs.count + this.tempTris.count;
    this.tempSegs.clear();
    this.tempTris.clear();
    this.full = false;
    this.nonFinite = false;
    this.minX = Infinity;
    this.minY = Infinity;
    this.maxX = -Infinity;
    this.maxY = -Infinity;
  }

  /** 미리 보기 조각으로 이미 보낸 글리프 인스턴스 수 */
  private instSent = 0;

  /**
   * 점진 빌드용 미리 보기 조각: 지난 조각 뒤로 마감한 객체들의 그림을 묶음 하나로(좌표는 (ox, oy) 기준 float32) 모은다.
   * 만드는 중인 표시 목록은 바꾸지 않는다(보낸 위치만 적는다). 객체 상자·무한선·이미지·외부 참조는 넣지 않는다.
   * view(미리 보기 화면 — 움직이지 않는다)를 주면 화면에서 보이지 않는 것을 뺀다:
   * 범위 밖 묶음, 반 픽셀보다 작은 객체는 선분·삼각형 하나만(한 픽셀 점으로 보인다), 너무 작아 그리지 않을 글자.
   */
  snapshot(ox: number, oy: number, view?: SnapshotView): DisplayList {
    const all = [...this.done, ...this.live];
    const kinds = ['segs', 'tris', 'tsegs', 'ttris'] as const;
    const rect = view?.rect;
    const px = view?.pxPerUnit ?? 0;
    // 묶음마다: 0 건너뜀(범위 밖), 1 모두, 2 객체마다 하나
    const mode = new Uint8Array(all.length);
    const total = [0, 0, 0, 0];
    for (let ci = 0; ci < all.length; ci++) {
      const c = all[ci]!;
      if (rect && (c.maxX < rect[0] || c.minX > rect[2] || c.maxY < rect[1] || c.minY > rect[3])) continue;
      const m = px > 0 && Math.pow(2, c.level) * px < 0.5 ? 2 : 1;
      mode[ci] = m;
      for (let k = 0; k < 4; k++) total[k]! += m === 1 ? c[kinds[k]!].length - c.sent[k]! : firstPerEntity(c[kinds[k]!], c.sent[k]!, k === 0 || k === 2 ? SEG_STRIDE : TRI_STRIDE * 3, k === 0 || k === 2 ? 4 : 2, null, 0, 0, 0);
    }
    const bufs = total.map((n) => new ArrayBuffer(n * 4));
    const at = [0, 0, 0, 0];
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let ci = 0; ci < all.length; ci++) {
      const c = all[ci]!;
      const m = mode[ci]!;
      let any = false;
      for (let k = 0; k < 4; k++) {
        const g = c[kinds[k]!];
        const from = c.sent[k]!;
        const n = g.length - from;
        c.sent[k] = g.length;
        if (!n || !m) continue;
        const stride = k === 0 || k === 2 ? SEG_STRIDE : TRI_STRIDE;
        const dx = c.ox - ox;
        const dy = c.oy - oy;
        const o = at[k]!;
        if (m === 2) {
          const w = firstPerEntity(g, from, k === 0 || k === 2 ? SEG_STRIDE : TRI_STRIDE * 3, k === 0 || k === 2 ? 4 : 2, bufs[k]!, o, dx, dy);
          at[k] = o + w;
          any ||= w > 0;
          continue;
        }
        any = true;
        new Uint32Array(bufs[k]!, o * 4, n).set(g.u32.subarray(from, from + n));
        const dst = new Float32Array(bufs[k]!, o * 4, n);
        const src = g.f32;
        for (let e = 0; e < n; e += stride) {
          dst[e] = src[from + e]! + dx;
          dst[e + 1] = src[from + e + 1]! + dy;
          if (stride === SEG_STRIDE) {
            dst[e + 2] = src[from + e + 2]! + dx;
            dst[e + 3] = src[from + e + 3]! + dy;
          }
        }
        at[k] = o + n;
      }
      if (any) {
        if (c.minX < minX) minX = c.minX;
        if (c.minY < minY) minY = c.minY;
        if (c.maxX > maxX) maxX = c.maxX;
        if (c.maxY > maxY) maxY = c.maxY;
      }
    }
    const chunk: ChunkData = {
      key: 'preview',
      ox,
      oy,
      minX,
      minY,
      maxX,
      maxY,
      segs: bufs[0]!,
      segCount: total[0]! / SEG_STRIDE,
      tris: bufs[1]!,
      triCount: total[1]! / TRI_STRIDE / 3,
      tsegs: bufs[2]!,
      tsegCount: total[2]! / SEG_STRIDE,
      ttris: bufs[3]!,
      ttriCount: total[3]! / TRI_STRIDE / 3,
    };
    const glyphs = this.snapshotGlyphs(view);
    return {
      chunks: minX <= maxX ? [chunk] : [],
      glyphs,
      entities: [],
      minX,
      minY,
      maxX,
      maxY,
      xlines: [],
      xlineHandles: [],
    };
  }

  /** 지난 조각 뒤로 마감한 객체의 글리프 인스턴스(쓰는 글리프만 이 조각 번호로). view: 범위 밖·너무 작은 글자는 뺀다 */
  private snapshotGlyphs(view?: SnapshotView): GlyphSet {
    const from = this.instSent;
    const to = this.instDone;
    this.instSent = to;
    const G = this.instG;
    const T = this.instT;
    const F = this.instF;
    // 넣을 인스턴스(글리프 높이 = |(c, d)|, 위치 = (e, f))
    const keep = new Uint8Array(Math.max(0, to - from));
    const rect = view?.rect;
    const minH = view?.pxPerUnit ? (view.minTextPx ?? 0.6) / view.pxPerUnit : 0;
    for (let i = from; i < to; i++) {
      const s = i * 8;
      if (minH && Math.hypot(F[s + 2]!, F[s + 3]!) < minH) continue;
      if (rect && (F[s + 4]! < rect[0] || F[s + 4]! > rect[2] || F[s + 5]! < rect[1] || F[s + 5]! > rect[3])) continue;
      keep[i - from] = 1;
    }
    // 전체 글리프 번호 → 조각 글리프 번호(-1 안 씀)
    const local = new Int32Array(this.glyphDefs.length).fill(-1);
    const used: number[] = [];
    for (let i = from; i < to; i++) {
      if (!keep[i - from]) continue;
      const g = G[i]!;
      if (local[g]! < 0) {
        local[g] = used.length;
        used.push(g);
      }
    }
    let nFill = 0;
    let nStroke = 0;
    for (const g of used) {
      const d = this.glyphDefs[g]!;
      if (d.kind === 0) nFill += d.data.length;
      else nStroke += d.data.length;
    }
    const fillVerts = new Float32Array(nFill);
    const strokeSegs = new Float32Array(nStroke);
    const glyphs: GlyphSet['glyphs'] = [];
    let fo = 0;
    let so = 0;
    for (const g of used) {
      const d = this.glyphDefs[g]!;
      if (d.kind === 0) {
        fillVerts.set(d.data, fo);
        glyphs.push({ kind: 0, first: fo / 2, count: d.data.length / 2, ...charOf(d) });
        fo += d.data.length;
      } else {
        strokeSegs.set(d.data, so);
        glyphs.push({ kind: 1, first: so / 4, count: d.data.length / 4, ...charOf(d) });
        so += d.data.length;
      }
    }
    // (투명, 글리프) 순서로 셈 정렬
    const nG = used.length;
    const cnt = new Int32Array(nG * 2);
    for (let i = from; i < to; i++) if (keep[i - from]) cnt[local[G[i]!]! * 2 + (T[i] ? 1 : 0)]!++;
    const pos = new Int32Array(nG * 2);
    const runs: GlyphSet['runs'] = [];
    let k = 0;
    for (const t of [0, 1])
      for (let g = 0; g < nG; g++) {
        const n = cnt[g * 2 + t]!;
        if (!n) continue;
        pos[g * 2 + t] = k;
        runs.push({ glyph: g, start: k, count: n, transparent: t === 1 });
        k += n;
      }
    const buf = new ArrayBuffer(k * GLYPH_STRIDE * 4);
    const f = new Float32Array(buf);
    for (let i = from; i < to; i++) {
      if (!keep[i - from]) continue;
      const slot = local[G[i]!]! * 2 + (T[i] ? 1 : 0);
      const p = pos[slot]!;
      pos[slot] = p + 1;
      const o = p * GLYPH_STRIDE;
      const s = i * 8;
      f[o] = F[s]!;
      f[o + 1] = F[s + 1]!;
      f[o + 2] = F[s + 2]!;
      f[o + 3] = F[s + 3]!;
      const e = F[s + 4]!;
      const ff = F[s + 5]!;
      const eh = Math.fround(e);
      const fh = Math.fround(ff);
      f[o + 4] = eh;
      f[o + 5] = e - eh;
      f[o + 6] = fh;
      f[o + 7] = ff - fh;
      f[o + 8] = F[s + 6]!;
      f[o + 9] = F[s + 7]!;
    }
    return { fillVerts, strokeSegs, glyphs, instances: buf, runs, instanceCount: k };
  }

  /** finishGlyphs가 만든 상자별 글리프 인스턴스 번호 */
  private boxGlyphs = new Int32Array(0);

  /**
   * 표시 목록으로 마감한다. packed면 객체 상자를 형식 배열(list.packed)로만 두고 entities는 비운다
   * (워커가 그대로 옮기고 메인이 unpackBoxes로 푼다). 아니면 entities에 상자 객체를 만든다.
   * 메모리가 모자라도 장면을 잃지 않는다. 버퍼를 줄이지 못하면 남는 자리째 넘기고, 글리프를 묶지 못하면 글리프만 뺀다(glyphsDropped).
   */
  finish(packed = false): DisplayList {
    // 객체가 빠져 비어 있는 묶음은 넘기지 않는다
    const all = [...this.done, ...this.live].filter((c) => c.segs.length + c.tris.length + c.tsegs.length + c.ttris.length > 0);
    // 묶음 번호: 만든 순서 → 목록 순서
    const pos = new Array<number>(this.chunkCount);
    for (let i = 0; i < all.length; i++) pos[all[i]!.index] = i;
    const R = this.boxR;
    for (let b = 0; b < this.boxN; b++) {
      const c = R[b * PACK]!;
      if (c >= 0) R[b * PACK] = pos[c]!;
    }
    // 묶음 버퍼는 take()가 옮기며(transfer) 바로 놓아 준다
    const chunks = all.map((c) => c.data());
    this.live.length = 0;
    this.done.length = 0;
    const glyphs = this.finishGlyphs();
    const n = this.boxN;
    const hs = this.boxHandles;
    let newline = false;
    for (const h of hs) if (h.includes('\n')) newline = true;
    const boxes: PackedBoxes = {
      count: n,
      handles: newline ? '' : hs.join('\n'),
      handleList: newline ? hs.slice() : undefined,
      bounds: new Float64Array(trimmed(this.boxB.buffer as ArrayBuffer, n * 32), 0, n * 4),
      ranges: new Int32Array(trimmed(this.boxR.buffer as ArrayBuffer, n * PACK * 4), 0, n * PACK),
      glyphs: this.boxGlyphs,
    };
    this.boxB = new Float64Array(0);
    this.boxR = new Int32Array(0);
    return {
      chunks,
      glyphs,
      entities: packed ? [] : unpackBoxes(boxes),
      packed: packed ? boxes : undefined,
      minX: this.totalMinX,
      minY: this.totalMinY,
      maxX: this.totalMaxX,
      maxY: this.totalMaxY,
      xlines: this.xlines,
      xlineHandles: this.xlineHandles,
      xlineOrd: this.xlines.length ? this.xlineOrd : undefined,
      images: this.images.length ? this.images : undefined,
      xrefs: this.xrefs.length ? this.xrefs : undefined,
      dashed: this.dashed || undefined,
    };
  }
}

/**
 * 전송용으로 묶은 객체 상자. 수백만 개의 작은 객체·배열을 구조화 복제하지 않고 형식 배열을 옮긴다(postMessage transfer).
 * 핸들은 '\n'으로 이은 문자열 하나(핸들에는 줄바꿈이 없다; 있으면 handleList를 쓴다).
 */
export interface PackedBoxes {
  count: number;
  handles: string;
  handleList?: string[];
  /** [minX, minY, maxX, maxY]×n */
  bounds: Float64Array;
  /** [묶음(-1 없음), seg 시작, 개수, tseg 시작, 개수, tri 시작, 개수, ttri 시작, 개수, 글리프 시작, 개수]×n */
  ranges: Int32Array;
  /** 상자들의 글리프 인스턴스 번호를 이어 붙인 것 */
  glyphs: Int32Array;
}


export function packBoxes(boxes: readonly EntityBox[]): PackedBoxes {
  const n = boxes.length;
  const bounds = new Float64Array(n * 4);
  const ranges = new Int32Array(n * PACK);
  let ng = 0;
  let newline = false;
  for (const b of boxes) {
    if (b.glyphs) ng += b.glyphs.length;
    if (b.handle.includes('\n')) newline = true;
  }
  const glyphs = new Int32Array(ng);
  let gi = 0;
  for (let i = 0; i < n; i++) {
    const b = boxes[i]!;
    const o = i * 4;
    bounds[o] = b.minX;
    bounds[o + 1] = b.minY;
    bounds[o + 2] = b.maxX;
    bounds[o + 3] = b.maxY;
    const r = i * PACK;
    ranges[r] = b.chunk ?? -1;
    const put = (k: number, v: [number, number] | undefined) => {
      if (!v) return;
      ranges[r + k] = v[0];
      ranges[r + k + 1] = v[1];
    };
    put(1, b.seg);
    put(3, b.tseg);
    put(5, b.tri);
    put(7, b.ttri);
    if (b.glyphs) {
      ranges[r + 9] = gi;
      ranges[r + 10] = b.glyphs.length;
      glyphs.set(b.glyphs, gi);
      gi += b.glyphs.length;
    }
  }
  const handles = newline ? '' : boxes.map((b) => b.handle).join('\n');
  return { count: n, handles, handleList: newline ? boxes.map((b) => b.handle) : undefined, bounds, ranges, glyphs };
}

/** 문자열 일부(a ≤ k < b)의 FNV-1a 해시 */
function hashRange(s: string, a: number, b: number): number {
  let h = 0x811c9dc5;
  for (let k = a; k < b; k++) h = Math.imul(h ^ s.charCodeAt(k), 0x01000193);
  return h >>> 0;
}

/**
 * 메인의 객체 상자 목록. 묶은 형식(PackedBoxes) 그대로 두고 필요한 상자만 객체로 꺼낸다.
 * 상자마다 객체·배열을 만들면 객체 하나에 수백 바이트가 들어, 290만 객체 도면(킬 시 지도)에서 메인 힙이 한계를 넘었다.
 * 핸들은 이은 문자열과 시작 위치로 두고, 핸들로 찾는 표는 처음 찾을 때 형식 배열로 만든다(같은 핸들은 뒤 상자가 이긴다).
 */
export class BoxList implements Iterable<EntityBox> {
  readonly length: number;
  /** [minX, minY, maxX, maxY]×n */
  readonly bounds: Float64Array;
  /** 상자를 바꾼 횟수(상자로 지은 나무가 낡았는지 — app/neargeom.ts) */
  rev = 0;
  private readonly ranges: Int32Array;
  private readonly glyphIds: Int32Array;
  private readonly text: string;
  private readonly list: string[] | undefined;
  /** 핸들 i는 text[starts[i], starts[i + 1] - 1) */
  private readonly starts: Int32Array;
  private table: Int32Array | null = null;

  constructor(p: PackedBoxes) {
    const n = p.count;
    this.length = n;
    this.bounds = p.bounds;
    this.ranges = p.ranges;
    this.glyphIds = p.glyphs;
    this.list = p.handleList;
    this.text = p.handleList ? '' : p.handles;
    this.starts = new Int32Array(this.list ? 0 : n + 1);
    if (!this.list) {
      let k = 0;
      for (let i = 1; i <= n; i++) {
        const nl = this.text.indexOf('\n', k);
        k = nl < 0 ? this.text.length + 1 : nl + 1;
        this.starts[i] = k;
      }
    }
  }

  static from(boxes: readonly EntityBox[]): BoxList {
    return new BoxList(packBoxes(boxes));
  }

  handle(i: number): string {
    return this.list ? this.list[i]! : this.text.slice(this.starts[i]!, this.starts[i + 1]! - 1);
  }

  /** 상자 하나를 객체로(unpackBoxes와 같은 모양) */
  at(i: number): EntityBox {
    const o = i * 4;
    const { bounds, ranges } = this;
    const b: EntityBox = { handle: this.handle(i), minX: bounds[o]!, minY: bounds[o + 1]!, maxX: bounds[o + 2]!, maxY: bounds[o + 3]! };
    const r = i * PACK;
    if (ranges[r + 2]) b.seg = [ranges[r + 1]!, ranges[r + 2]!];
    if (ranges[r + 4]) b.tseg = [ranges[r + 3]!, ranges[r + 4]!];
    if (ranges[r + 6]) b.tri = [ranges[r + 5]!, ranges[r + 6]!];
    if (ranges[r + 8]) b.ttri = [ranges[r + 7]!, ranges[r + 8]!];
    if (ranges[r]! >= 0) b.chunk = ranges[r]!;
    const gc = ranges[r + 10]!;
    if (gc) b.glyphs = Array.from(this.glyphIds.subarray(ranges[r + 9]!, ranges[r + 9]! + gc));
    return b;
  }

  /** 상자를 바꾼다(이은 외부 참조의 범위 — app/refs.ts) */
  setBounds(i: number, b: { minX: number; minY: number; maxX: number; maxY: number }): void {
    this.bounds.set([b.minX, b.minY, b.maxX, b.maxY], i * 4);
    this.rev++;
  }


  /** 핸들의 상자 번호(없으면 -1) */
  indexOf(handle: string): number {
    const t = (this.table ??= this.buildTable());
    const mask = t.length - 1;
    for (let s = hashRange(handle, 0, handle.length) & mask; ; s = (s + 1) & mask) {
      const v = t[s]!;
      if (v === 0) return -1;
      if (this.handleIs(v - 1, handle)) return v - 1;
    }
  }

  private handleIs(i: number, h: string): boolean {
    if (this.list) return this.list[i] === h;
    const a = this.starts[i]!;
    if (this.starts[i + 1]! - 1 - a !== h.length) return false;
    for (let k = 0; k < h.length; k++) if (this.text.charCodeAt(a + k) !== h.charCodeAt(k)) return false;
    return true;
  }

  private buildTable(): Int32Array {
    let size = 2;
    while (size < this.length * 2) size *= 2;
    const t = new Int32Array(size);
    const mask = size - 1;
    // 뒤 상자부터 넣어 같은 핸들이면 뒤 것을 먼저 찾게 한다(예전 Map과 같다)
    for (let i = this.length - 1; i >= 0; i--) {
      const h = this.list ? hashRange(this.list[i]!, 0, this.list[i]!.length) : hashRange(this.text, this.starts[i]!, this.starts[i + 1]! - 1);
      let s = h & mask;
      while (t[s]) s = (s + 1) & mask;
      t[s] = i + 1;
    }
    return t;
  }

  *[Symbol.iterator](): Iterator<EntityBox> {
    for (let i = 0; i < this.length; i++) yield this.at(i);
  }

  /** 가끔 쓰는 명령(모두 선택, 도면층으로 선택)용: 상자를 하나씩 꺼내 고른다 */
  filter(f: (b: EntityBox) => boolean): EntityBox[] {
    const out: EntityBox[] = [];
    for (let i = 0; i < this.length; i++) {
      const b = this.at(i);
      if (f(b)) out.push(b);
    }
    return out;
  }

  map<T>(f: (b: EntityBox) => T): T[] {
    const out = new Array<T>(this.length);
    for (let i = 0; i < this.length; i++) out[i] = f(this.at(i));
    return out;
  }
}

/** packBoxes를 되돌린다(빈 범위·없는 묶음·글리프는 두지 않는다) */
export function unpackBoxes(p: PackedBoxes): EntityBox[] {
  const n = p.count;
  const handles = p.handleList ?? (n ? p.handles.split('\n') : []);
  const { bounds, ranges, glyphs } = p;
  const out = new Array<EntityBox>(n);
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const b: EntityBox = { handle: handles[i]!, minX: bounds[o]!, minY: bounds[o + 1]!, maxX: bounds[o + 2]!, maxY: bounds[o + 3]! };
    const r = i * PACK;
    if (ranges[r + 2]) b.seg = [ranges[r + 1]!, ranges[r + 2]!];
    if (ranges[r + 4]) b.tseg = [ranges[r + 3]!, ranges[r + 4]!];
    if (ranges[r + 6]) b.tri = [ranges[r + 5]!, ranges[r + 6]!];
    if (ranges[r + 8]) b.ttri = [ranges[r + 7]!, ranges[r + 8]!];
    if (ranges[r]! >= 0) b.chunk = ranges[r]!;
    const gc = ranges[r + 10]!;
    if (gc) b.glyphs = Array.from(glyphs.subarray(ranges[r + 9]!, ranges[r + 9]! + gc));
    out[i] = b;
  }
  return out;
}

/** 전송할 때 넘길 버퍼 목록 */
export function transferables(dl: DisplayList): ArrayBuffer[] {
  const out: ArrayBuffer[] = [];
  for (const c of dl.chunks) out.push(c.segs, c.tris, c.tsegs, c.ttris);
  out.push(dl.glyphs.instances, dl.glyphs.fillVerts.buffer as ArrayBuffer, dl.glyphs.strokeSegs.buffer as ArrayBuffer);
  for (const im of dl.images ?? []) out.push(im.verts.buffer as ArrayBuffer);
  return out;
}

// ---------------------------------------------------------------------------
// 자르기 도우미
// ---------------------------------------------------------------------------

interface Clip {
  poly: number[];
  inverted: boolean;
  convex: boolean;
  bbox: [number, number, number, number];
  /** 오목한 경계를 나눈 반시계 삼각형들(처음 쓸 때 만든다) */
  parts?: number[][];
}

/**
 * 볼록 조각을 오목하거나 뒤집은 경계로 자른다(760차 — 전에는 조각의 무게중심이 안이면 통째로 남기고 밖이면 통째로 버려, 채움이 경계를 넘거나 사라졌다).
 * 경계의 변이 지나지 않는 조각(거의 모두)은 무게중심으로 정한다
 */
function clipConcave(pg: number[], c: Clip): number[][] {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  let cx = 0;
  let cy = 0;
  const n = pg.length / 2;
  for (let i = 0; i < pg.length; i += 2) {
    x0 = Math.min(x0, pg[i]!);
    x1 = Math.max(x1, pg[i]!);
    y0 = Math.min(y0, pg[i + 1]!);
    y1 = Math.max(y1, pg[i + 1]!);
    cx += pg[i]! / n;
    cy += pg[i + 1]! / n;
  }
  const p = c.poly;
  let cut = false;
  for (let i = 0, j = p.length - 2; i < p.length && !cut; j = i, i += 2) cut = !!segmentInBox(p[j]!, p[j + 1]!, p[i]!, p[i + 1]!, [x0, y0, x1, y1]);
  if (!cut) return pointInPolygon(cx, cy, p) !== c.inverted ? [pg] : [];
  if (!c.parts) {
    const idx = earcut(p);
    c.parts = [];
    for (let i = 0; i < idx.length; i += 3) c.parts.push(ccw([0, 1, 2].flatMap((k) => [p[idx[i + k]! * 2]!, p[idx[i + k]! * 2 + 1]!])));
  }
  const near = c.parts.filter((t) => !(Math.max(t[0]!, t[2]!, t[4]!) < x0 || Math.min(t[0]!, t[2]!, t[4]!) > x1 || Math.max(t[1]!, t[3]!, t[5]!) < y0 || Math.min(t[1]!, t[3]!, t[5]!) > y1));
  return c.inverted ? near.reduce((list, t) => list.flatMap((q) => outsideTriangle(q, t)), [pg]) : near.map((t) => clipConvex(pg, t));
}

/** 볼록 조각에서 반시계 삼각형 t를 뺀 볼록 조각들 */
function outsideTriangle(pg: number[], t: number[]): number[][] {
  const out: number[][] = [];
  let rest = pg;
  for (let i = 0; i < 6; i += 2) {
    const a = [t[i]!, t[i + 1]!];
    const b = [t[(i + 2) % 6]!, t[(i + 3) % 6]!];
    const off = halfPlane(rest, b[0]!, b[1]!, a[0]!, a[1]!);
    if (off.length >= 6) out.push(off);
    rest = halfPlane(rest, a[0]!, a[1]!, b[0]!, b[1]!);
    if (rest.length < 6) return [pg];
  }
  return out;
}

/** 반시계 방향 다각형으로 */
function ccw(poly: number[]): number[] {
  let a = 0;
  const n = poly.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    a += poly[i * 2]! * poly[j * 2 + 1]! - poly[j * 2]! * poly[i * 2 + 1]!;
  }
  if (a >= 0) return poly.slice();
  const out: number[] = [];
  for (let i = n - 1; i >= 0; i--) out.push(poly[i * 2]!, poly[i * 2 + 1]!);
  return out;
}

function isConvex(poly: number[]): boolean {
  const n = poly.length / 2;
  let sign = 0;
  for (let i = 0; i < n; i++) {
    const ax = poly[i * 2]!;
    const ay = poly[i * 2 + 1]!;
    const bx = poly[((i + 1) % n) * 2]!;
    const by = poly[((i + 1) % n) * 2 + 1]!;
    const cx = poly[((i + 2) % n) * 2]!;
    const cy = poly[((i + 2) % n) * 2 + 1]!;
    const z = (bx - ax) * (cy - by) - (by - ay) * (cx - bx);
    if (Math.abs(z) < 1e-15) continue;
    if (!sign) sign = Math.sign(z);
    else if (Math.sign(z) !== sign) return false;
  }
  return true;
}

/** 홀짝 규칙 점 포함 */
export function pointInPolygon(x: number, y: number, poly: number[]): boolean {
  let inside = false;
  const n = poly.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i * 2]!;
    const yi = poly[i * 2 + 1]!;
    const xj = poly[j * 2]!;
    const yj = poly[j * 2 + 1]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** 선분과 다각형 변의 교점 매개변수(0~1)를 ts에 더한다 */
function segmentPolygonParams(x0: number, y0: number, x1: number, y1: number, poly: number[], ts: number[]): void {
  const n = poly.length / 2;
  const rx = x1 - x0;
  const ry = y1 - y0;
  for (let i = 0; i < n; i++) {
    const ax = poly[i * 2]!;
    const ay = poly[i * 2 + 1]!;
    const bx = poly[((i + 1) % n) * 2]!;
    const by = poly[((i + 1) % n) * 2 + 1]!;
    const sx = bx - ax;
    const sy = by - ay;
    const den = rx * sy - ry * sx;
    if (Math.abs(den) < 1e-18) continue;
    const t = ((ax - x0) * sy - (ay - y0) * sx) / den;
    const u = ((ax - x0) * ry - (ay - y0) * rx) / den;
    if (t > 0 && t < 1 && u >= 0 && u <= 1) ts.push(t);
  }
}

/** 볼록(반시계) 다각형으로 다각형 자르기(Sutherland–Hodgman) */
export function clipConvex(subject: number[], clip: number[]): number[] {
  let out = subject;
  const n = clip.length / 2;
  for (let i = 0; i < n && out.length >= 6; i++) out = halfPlane(out, clip[i * 2]!, clip[i * 2 + 1]!, clip[((i + 1) % n) * 2]!, clip[((i + 1) % n) * 2 + 1]!);
  return out;
}

/** 볼록 다각형에서 a → b의 왼쪽만 */
function halfPlane(input: number[], ax: number, ay: number, bx: number, by: number): number[] {
  const side = (x: number, y: number) => (bx - ax) * (y - ay) - (by - ay) * (x - ax);
  const out: number[] = [];
  const m = input.length / 2;
  for (let k = 0; k < m; k++) {
    const px = input[k * 2]!;
    const py = input[k * 2 + 1]!;
    const qx = input[((k + 1) % m) * 2]!;
    const qy = input[((k + 1) % m) * 2 + 1]!;
    const sp = side(px, py);
    const sq = side(qx, qy);
    if (sp >= 0) out.push(px, py);
    if (sp >= 0 !== sq >= 0) {
      const t = sp / (sp - sq);
      out.push(px + (qx - px) * t, py + (qy - py) * t);
    }
  }
  return out;
}

/** 그림(선분·삼각형)을 경계들이 모두 겹친 곳만 남긴다(이은 외부 참조의 고르기 — app/refs.ts) */
export function clipShape(g: { segs: number[]; tris?: number[] }, polys: readonly number[][]): { segs: number[]; tris: number[] } {
  const clips = polys.map((p) => clipOf(p, false));
  const out = { segs: [] as number[], tris: [] as number[] };
  for (let i = 0; i + 3 < g.segs.length; i += 4) {
    const [x0, y0, x1, y1] = g.segs.slice(i, i + 4) as [number, number, number, number];
    const ts = [0, 1];
    for (const c of clips) segmentPolygonParams(x0, y0, x1, y1, c.poly, ts);
    ts.sort((a, b) => a - b);
    for (let k = 0; k + 1 < ts.length; k++) {
      const t = (ts[k]! + ts[k + 1]!) / 2;
      if (ts[k + 1]! - ts[k]! < 1e-12 || !clips.every((c) => pointInPolygon(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, c.poly))) continue;
      out.segs.push(x0 + (x1 - x0) * ts[k]!, y0 + (y1 - y0) * ts[k]!, x0 + (x1 - x0) * ts[k + 1]!, y0 + (y1 - y0) * ts[k + 1]!);
    }
  }
  const t = g.tris ?? [];
  for (let i = 0; i + 5 < t.length; i += 6) {
    for (const pg of clipPieces(t.slice(i, i + 6), clips)) for (let k = 1; k + 1 < pg.length / 2; k++) out.tris.push(pg[0]!, pg[1]!, pg[k * 2]!, pg[k * 2 + 1]!, pg[k * 2 + 2]!, pg[k * 2 + 3]!);
  }
  return out;
}

/** 볼록 조각을 경계들로 잘라 남은 볼록 조각들 */
function clipPieces(pg: number[], clips: readonly Clip[]): number[][] {
  let polys = [pg];
  for (const c of clips) polys = polys.flatMap((q) => (c.convex && !c.inverted ? [clipConvex(q, c.poly)] : clipConcave(q, c))).filter((q) => q.length >= 6);
  return polys;
}

function clipOf(poly: number[], inverted: boolean): Clip {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < poly.length; i += 2) {
    minX = Math.min(minX, poly[i]!);
    maxX = Math.max(maxX, poly[i]!);
    minY = Math.min(minY, poly[i + 1]!);
    maxY = Math.max(maxY, poly[i + 1]!);
  }
  return { poly: ccw(poly), inverted, convex: isConvex(poly), bbox: [minX, minY, maxX, maxY] };
}
