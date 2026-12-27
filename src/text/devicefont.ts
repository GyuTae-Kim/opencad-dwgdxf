/**
 * 실은 글꼴(단선 · Liberation · Noto Sans KR 조각)에 없는 글자를 이 기기의 글꼴에서 본뜬다(813차). 그 글자가 나올 때만 하고, 받는 것은 없다.
 * 글자를 보이지 않는 캔버스에 크게 그려 가장자리를 따라간다. 나온 것은 다른 글꼴과 같은 윤곽이라 화면 · PDF · PNG · 인쇄 · 분해가 모두 같은 글자를 쓴다.
 *  - 폭과 자리: 한자와 가나는 실은 한자와 같이 전각 한 칸, 기준선도 같다. 그래서 정렬과 줄바꿈이 옆 글자와 어긋나지 않는다
 *  - 기기에도 없는 글자는 null이다. 브라우저가 대신 그리는 네모를, 어느 글꼴에도 없는 글자의 네모와 견줘 알아본다
 *  - 색이 든 그림 글자는 윤곽이 뜻을 잃어 없는 것으로 본다
 */
import type { GlyphGeom } from './fonts';

/** 도면의 글꼴 이름으로 가른 자형. null이면 모름 */
export type Script = 'ja' | 'cn' | 'tw' | null;
/** 캔버스에 그린 글자 하나: 불투명도(0~255), 기준선과 시작의 자리, 전각 한 칸의 크기, 나아가는 폭 */
export interface Raster {
  a: Uint8Array;
  w: number;
  h: number;
  x: number;
  y: number;
  em: number;
  advance: number;
}
export type Painter = (ch: string, script: Script) => Raster | null;

/** AutoCAD의 큰 글꼴(bigfont · extfont는 일본어, chineset은 번체, gbcbig은 간체)과 Windows · macOS의 글꼴 이름 */
export function scriptOf(font: string, bigFont = ''): Script {
  const n = `${font} ${bigFont}`.toLowerCase();
  if (/simsun|simhei|simkai|simfang|fangsong|kaiti|yahei|\bdeng(xian)?\b|gbcbig|gbenor|gbeitc|hztxt|hzfs|gbk|gb2312|\bst(song|heiti|kaiti|fangsong|xihei)|(sans|serif|pingfang|heiti|songti)[ -]?sc\b|宋体|黑体|楷体|仿宋|微软雅黑|等线/.test(n)) return 'cn';
  if (/mingliu|jhenghei|dfkai|chineset|(sans|serif|pingfang|heiti|songti)[ -]?tc\b|細明|明體|標楷|正黑/.test(n)) return 'tw';
  if (/ms ?p?(ui )?gothic|ms ?p?mincho|ｍｓ|meiryo|yu ?(gothic|mincho)|hiragino|biz ?ud|(sans|serif)[ -]?jp\b|\bbigfont\b|\bextfont2?\b|ゴシック|明朝|メイリオ/.test(n)) return 'ja';
  return null;
}

const EM = 256;
const PAD = 96;
const SIDE = EM + PAD * 2;
const NAMES: Record<string, string> = {
  ja: '"Hiragino Sans","Yu Gothic","Meiryo","MS Gothic","Noto Sans CJK JP","Noto Sans JP"',
  cn: '"PingFang SC","Microsoft YaHei","SimHei","Noto Sans CJK SC","Noto Sans SC"',
  tw: '"PingFang TC","Microsoft JhengHei","Noto Sans CJK TC","Noto Sans TC"',
  ko: '"Apple SD Gothic Neo","Malgun Gothic","Noto Sans CJK KR","Noto Sans KR"',
};
const listOf = (s: Script): string => [...new Set([s ?? 'ko', 'ko', 'ja', 'cn', 'tw'])].map((k) => NAMES[k]!).join(',') + ',sans-serif';

/** 이 기기의 캔버스. 워커에서는 OffscreenCanvas만 있다 */
function canvasPainter(): Painter | null {
  let c: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null = null;
  try {
    if (typeof OffscreenCanvas === 'function') c = new OffscreenCanvas(SIDE, SIDE).getContext('2d', { willReadFrequently: true });
    else if (typeof CanvasRenderingContext2D === 'function') c = Object.assign(document.createElement('canvas'), { width: SIDE, height: SIDE }).getContext('2d', { willReadFrequently: true });
  } catch {
    // 캔버스를 막은 브라우저
  }
  if (!c) return null;
  const g = c;
  return (ch, script) => {
    g.clearRect(0, 0, SIDE, SIDE);
    g.font = `400 ${EM}px ${listOf(script)}`;
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#000';
    g.fillText(ch, PAD, EM);
    const d = g.getImageData(0, 0, SIDE, SIDE).data;
    const a = new Uint8Array(SIDE * SIDE);
    for (let i = 0, k = 0; i < a.length; i++, k += 4) {
      const v = d[k + 3]!;
      if (!v) continue;
      a[i] = v;
      if (v > 200 && d[k]! + d[k + 1]! + d[k + 2]! > 90) return null;
    }
    return { a, w: SIDE, h: SIDE, x: PAD, y: EM, em: EM, advance: g.measureText(ch).width };
  };
}

const area = (c: readonly number[]): number => {
  let s = 0;
  for (let i = 0, j = c.length - 2; i < c.length; j = i, i += 2) s += c[j]! * c[i + 1]! - c[i]! * c[j + 1]!;
  return s / 2;
};

/** 불투명도가 절반인 자리를 이은 닫힌 줄들(기준선이 y = 0, 위가 +, 단위는 픽셀). 바깥은 시계, 구멍은 반시계 방향(트루타입과 같음). 일의 양은 픽셀 수 */
export function traceRaster(r: Raster): number[][] {
  const { a, w, h } = r;
  const at = (x: number, y: number): number => (x < 0 || y < 0 || x >= w || y >= h ? 0 : a[y * w + x]!);
  // 칸의 변마다 번호: 가로 변(x, y)-(x+1, y)은 짝수, 세로 변(x, y)-(x, y+1)은 홀수
  const W = w + 2;
  const next = new Map<number, number>();
  // 칠한 데의 둘레만 본다: 캔버스의 넷 가운데 셋은 비었다
  let [x0, x1, y0, y1] = [w, -1, h, -1];
  for (let y = 0; y < h; y++)
    for (let x = 0, i = y * w; x < w; x++, i++)
      if (a[i]! > 127) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        y1 = y;
      }
  for (let y = y0 - 1; y <= y1; y++) {
    let p = 0;
    let q = 0;
    for (let x = x0 - 1; x <= x1; x++) {
      const s = at(x + 1, y);
      const t = at(x + 1, y + 1);
      const k = (p > 127 ? 1 : 0) | (s > 127 ? 2 : 0) | (t > 127 ? 4 : 0) | (q > 127 ? 8 : 0);
      if (k && k < 15) {
        const o = ((y + 1) * W + x + 1) * 2;
        const top = o;
        const left = o + 1;
        const right = o + 3;
        const low = o + W * 2;
        // 채운 쪽을 (그림에서) 오른쪽에 두고 지난다
        const go = (f: number, g: number): void => void next.set(f, g);
        const full = p + q + s + t > 510;
        if (k === 1) go(top, left);
        else if (k === 2) go(right, top);
        else if (k === 3) go(right, left);
        else if (k === 4) go(low, right);
        else if (k === 5) full ? (go(top, right), go(low, left)) : (go(top, left), go(low, right));
        else if (k === 6) go(low, top);
        else if (k === 7) go(low, left);
        else if (k === 8) go(left, low);
        else if (k === 9) go(top, low);
        else if (k === 10) full ? (go(left, top), go(right, low)) : (go(right, top), go(left, low));
        else if (k === 11) go(right, low);
        else if (k === 12) go(left, right);
        else if (k === 13) go(top, right);
        else go(left, top);
      }
      p = s;
      q = t;
    }
  }
  const out: number[][] = [];
  const spot = (e: number): [number, number] => {
    const i = e >> 1;
    const x = (i % W) - 1;
    const y = Math.floor(i / W) - 1;
    const u = at(x, y);
    const v = e & 1 ? at(x, y + 1) : at(x + 1, y);
    const f = (127.5 - u) / (v - u);
    return e & 1 ? [x + 0.5 - r.x, r.y - (y + 0.5 + f)] : [x + 0.5 + f - r.x, r.y - (y + 0.5)];
  };
  while (next.size) {
    const first = next.keys().next().value!;
    const c: number[] = [];
    let e: number | undefined = first;
    while (e !== undefined) {
      const n: number | undefined = next.get(e);
      if (n === undefined) break;
      next.delete(e);
      c.push(...spot(e));
      e = n;
    }
    if (c.length >= 6) out.push(c);
  }
  return out;
}

/** 닫힌 줄에서 tol 안에 드는 점을 뺀다 */
function thinned(c: number[], tol: number): number[] {
  const n = c.length / 2;
  // 첫 점에서 가장 먼 점으로 둘로 나눈다
  let far = 0;
  let best = -1;
  for (let i = 1; i < n; i++) {
    const d = (c[i * 2]! - c[0]!) ** 2 + (c[i * 2 + 1]! - c[1]!) ** 2;
    if (d > best) [best, far] = [d, i];
  }
  const keep = new Uint8Array(n);
  keep[0] = keep[far] = 1;
  const todo: [number, number][] = [
    [0, far],
    [far, n],
  ];
  while (todo.length) {
    const [i, j] = todo.pop()!;
    const ax = c[i * 2]!;
    const ay = c[i * 2 + 1]!;
    const bx = c[(j % n) * 2]! - ax;
    const by = c[(j % n) * 2 + 1]! - ay;
    const l = Math.hypot(bx, by) || 1;
    let m = -1;
    let top = tol;
    for (let k = i + 1; k < j; k++) {
      const d = Math.abs((c[k * 2]! - ax) * by - (c[k * 2 + 1]! - ay) * bx) / l;
      if (d > top) [top, m] = [d, k];
    }
    if (m < 0) continue;
    keep[m] = 1;
    todo.push([i, m], [m, j]);
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(c[i * 2]!, c[i * 2 + 1]!);
  return out;
}

interface Shape {
  contours: number[][];
  box: [number, number, number, number];
  advance: number;
  /** 가장 큰 줄이 온 상자를 채운 네모인지 */
  boxy: boolean;
}
function shapeOf(r: Raster | null): Shape | null {
  if (!r) return null;
  const contours = traceRaster(r);
  const box: Shape['box'] = [Infinity, Infinity, -Infinity, -Infinity];
  let big = 0;
  for (const c of contours) {
    big = Math.max(big, Math.abs(area(c)));
    for (let i = 0; i < c.length; i += 2) {
      box[0] = Math.min(box[0], c[i]!);
      box[1] = Math.min(box[1], c[i + 1]!);
      box[2] = Math.max(box[2], c[i]!);
      box[3] = Math.max(box[3], c[i + 1]!);
    }
  }
  return { contours, box, advance: r.advance, boxy: big > 0.85 * (box[2] - box[0]) * (box[3] - box[1]) };
}

/** 전각 한 칸을 쓰는 글자(한자 · 가나 · 전각 부호)와, 실은 글꼴에서 0.92칸인 한글(글꼴 조각을 받지 못한 동안) */
const hangul = (code: number): boolean => code >= 0xac00 && code <= 0xd7a3;
const wide = (code: number): boolean => (code >= 0x2e80 && code <= 0xa4cf) || (code >= 0xf900 && code <= 0xfaff) || (code >= 0xfe30 && code <= 0xfe4f) || (code >= 0xff01 && code <= 0xff60) || (code >= 0x20000 && code <= 0x3fffd);
/** 글자의 모양이 없는 것: 조종 문자 · 사용자 영역 · 짝이 없는 대리 문자 */
const shapeless = (code: number): boolean => code < 0x20 || (code >= 0x7f && code < 0xa0) || (code >= 0xd800 && code <= 0xf8ff) || code >= 0xf0000;

export class DeviceFont {
  private paint: Painter | null | undefined;
  private readonly got = new Map<string, GlyphGeom | null>();
  private readonly none = new Map<string, Shape[]>();

  constructor(painter?: Painter | null) {
    this.paint = painter;
  }

  /**
   * code의 모양(문자 높이 = 1). upright는 전각 한 칸(em)이 문자 높이의 몇 배인지.
   * triangles는 윤곽을 세모로 나누는 함수(fonts.ts triangulateContours)
   */
  glyph(code: number, script: Script, upright: number, triangles: (c: number[][]) => number[]): GlyphGeom | null {
    if (shapeless(code)) return null;
    const key = `${code}|${script ?? ''}|${upright}`;
    let g = this.got.get(key);
    if (g !== undefined) return g;
    g = null;
    if (this.paint === undefined) this.paint = canvasPainter();
    if (this.paint) {
      const r = this.paint(String.fromCodePoint(code), script);
      const s = shapeOf(r);
      if (r && s?.contours.length && !this.isNone(s, script)) {
        const k = upright / r.em;
        const contours = s.contours.map((c) => thinned(c, r.em / 700).map((v) => v * k)).filter((c) => c.length >= 6);
        g = {
          advance: hangul(code) ? 0.92 * upright : wide(code) ? upright : r.advance * k,
          tris: new Float32Array(triangles(contours)),
          contours: contours.map((c) => new Float32Array(c)),
          minX: s.box[0] * k,
          minY: s.box[1] * k,
          maxX: s.box[2] * k,
          maxY: s.box[3] * k,
        };
      }
    }
    this.got.set(key, g);
    return g;
  }

  /** 브라우저가 없는 글자 대신 그린 네모인지. 어느 글꼴에도 없는 글자 둘(배정되지 않은 것 · 쓰지 않는 자리)의 네모와 견준다 */
  private isNone(s: Shape, script: Script): boolean {
    const key = script ?? '';
    let refs = this.none.get(key);
    if (!refs) this.none.set(key, (refs = [0x0378, 0x10fffd].flatMap((c) => shapeOf(this.paint!(String.fromCodePoint(c), script)) ?? []).filter((x) => x.contours.length)));
    return refs.some((x) => Math.abs(x.advance - s.advance) < 2 && x.box.every((v, i) => Math.abs(v - s.box[i]!) < 2) && (s.boxy || !x.boxy) && (x.boxy || Math.abs(x.contours.length - s.contours.length) < 1));
  }
}
