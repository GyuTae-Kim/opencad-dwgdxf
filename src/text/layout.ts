/**
 * 문자 배치: TEXT·ATTRIB 한 줄 문자와 MTEXT 여러 줄 문자를 글리프 위치로 바꾼다.
 * 결과 좌표는 문자 로컬 좌표(TEXT: 정렬점 기준 OCS, MTEXT: 삽입점 기준·문자 방향 X축)이다.
 */
import type { CadColor, TextStyle } from '../core/model';
import type { FontFace, GlyphGeom, OutlineLibrary } from './fonts';
import { gdtFace, isGdtFont, latinFamilyOf, strokeFace } from './fonts';
import { scriptOf } from './devicefont';
import type { ShxLibrary } from './shx';
import { LINE_STEP } from './linestep';
import { type Paragraph, type RunStyle, TOGGLE_OVERLINE, TOGGLE_STRIKE, TOGGLE_UNDERLINE, parseMText, parseTextString } from './mtext';

/** 트루타입 기울임꼴을 기울기로 그릴 때의 각도(원호 정렬 문자와 같다) */
const ITALIC_SLANT = (15 * Math.PI) / 180;
/** 트루타입 굵게: 글리프를 이만큼(글자 크기 비율) 옆으로 한 번 더 그린다 */
const BOLD_SHIFT = 0.035;

/** 문자 스타일의 트루타입 굵게·기울임(확장 데이터 1071 비트, SHX 스타일은 없음) */
function styleWeight(style: TextStyle | undefined): { bold: boolean; italic: boolean } {
  const f = style?.fontFlags ?? 0;
  const ttf = !!style && (!!style.fontFamily || !isShxFont(style.font || 'txt'));
  return { bold: ttf && (f & 0x2000000) !== 0, italic: ttf && (f & 0x1000000) !== 0 };
}

/** 2D 아핀 [a, b, c, d, e, f]: x' = a x + c y + e, y' = b x + d y + f */
export type Affine = [number, number, number, number, number, number];

export function affMul(p: Affine, q: Affine): Affine {
  return [
    p[0] * q[0] + p[2] * q[1],
    p[1] * q[0] + p[3] * q[1],
    p[0] * q[2] + p[2] * q[3],
    p[1] * q[2] + p[3] * q[3],
    p[0] * q[4] + p[2] * q[5] + p[4],
    p[1] * q[4] + p[3] * q[5] + p[5],
  ];
}

export function affApply(m: Affine, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

export interface PlacedGlyph {
  geom: GlyphGeom;
  kind: 'stroke' | 'outline';
  /** 글리프 좌표 → 문자 로컬 좌표 */
  m: Affine;
  color: CadColor | null;
}

export interface TextLine {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  color: CadColor | null;
}

export interface TextLayout {
  glyphs: PlacedGlyph[];
  lines: TextLine[];
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  /** MTEXT 배경 가리기 사각형 [x0, y0, x1, y1] */
  background?: [number, number, number, number];
  /** MTEXT 테두리 */
  frame?: boolean;
  /** 한 줄 문자의 중간(M) 자리맞추기 점 높이(기준선에서, 문자 높이 단위 — `layoutText`) */
  middle?: number;
  /** 여러 단 MTEXT: 문단마다 첫 줄이 든 단(0부터, parseMText의 문단 차례) */
  paraColumns?: number[];
  /** 여러 단 MTEXT: 줄이 든 단 수 */
  columnsUsed?: number;
  /**
   * MTEXT 줄마다 글·자리(`layoutMText`의 `textLines`를 줄 때만 — 588차, 분해가 그림과 같은 줄을 받는다): 줄 첫 글자 자리 x(정렬·들여쓰기·단 반영)·
   * 기준선 base·줄 폭·문단 정렬(1 왼쪽, 2 가운데, 3 오른쪽, 4 양쪽)
   */
  textLines?: {
    text: string;
    x: number;
    base: number;
    width: number;
    align: number;
    /**
     * 589차: 줄 안 서식 조각마다(높이·폭 비율·기울기·자간·색·세로 정렬·글꼴이 바뀌는 자리에서 나눔) 글·첫 자리 x·기준선(\A 세로 정렬 반영)·
     * 폭·서식 — 분해가 조각마다 TEXT를 그 서식으로 짓는다. 590차: 쌓기 글(\S)은 위·아래 두 조각(그리기 자리·그 자리 높이 — 755차 전에는 0.7배)
     */
    runs: { text: string; x: number; base: number; width: number; style: RunStyle }[];
    /**
     * 590차: 쌓기 글의 선(분수선 `/`·사선 `#` — 그리기 `lines`와 같은 값) — 분해가 LINE으로 짓는다. 591차: 밑줄(\L)·윗줄(\O)·취소선(\K)
     * 선도(그 줄 장식 고리의 같은 값 — 항목마다 한 선)
     */
    lines?: TextLine[];
  }[];
}

/** 글자를 찾을 글꼴 순서 */
interface Faces {
  chain: FontFace[];
  primary: FontFace;
  /** 큰 글꼴 크기의 면(도면의 글꼴 이름이 가리키는 자형) */
  cjk: FontFace | null;
}

const SHX_FONT = /\.shx$/i;
const LETTER = /\p{L}/u;

/** 글꼴 이름이 SHX(단선)인지. 확장자가 없는 txt·simplex 같은 이름도 SHX다. */
export function isShxFont(font: string): boolean {
  const f = font.trim().toLowerCase();
  if (!f) return true;
  if (SHX_FONT.test(f)) return true;
  if (/\.(ttf|ttc|otf)$/.test(f)) return false;
  // 확장자 없는 이름: 알려진 SHX 이름이면 SHX, 아니면 트루타입 글꼴 이름
  return /^(txt|simplex|romans|romand|romanc|romant|italic|italicc|italict|scripts|scriptc|greeks|greekc|gothice|gothicg|gothici|isocp|isocp2|isocp3|isoct|isoct2|isoct3|monotxt|syastro|symap|symath|symeteo|symusic|complex|gdt|amgdt|whgtxt|whgdtxt|whtgtxt|whtmtxt|hgtxt|ghs|bigfont|chineset|extfont|extfont2|.+\.shx)$/.test(f);
}

/**
 * 그리는 문자 높이. 객체 높이가 0·음수·비유한(규격 밖 — TEXT·MTEXT 높이 물음은 양수만 받고 SCALE 배율도 양수만이라 어떤 명령도
 * 만들지 않는 값)이면 스타일 고정 높이 → 마지막 높이(STYLE 42) → 2.5 차례로 대신한다(523차 — 뒤집힌 글로 그리지 않음).
 * 편집 길(높이 재기·축척·TXT2MTXT·편집 모서리 거르기)도 이 값으로 세어 그린 글과 맞춘다(548차).
 */
export function drawnTextHeight(h: number, style: { height?: number; lastHeight?: number } | undefined): number {
  return h > 0 ? h : style?.height || style?.lastHeight || 2.5;
}

/**
 * 정렬(A)·맞춤(F) 문자가 나아가는 방향(755차): 두 점은 글이 든 구간의 양 끝이라 거꾸로 쓴 글도 그 사이에 든다. 거꾸로 쓴 글은 글자 축(rot)의
 * 반대쪽으로 나아가므로, 두 점의 방향이 문자 회전과 반대면(대칭한 글 — MIRRTEXT 1) 첫 점에서, 같으면(특성에서 거꾸로를 켠 글) 둘째 점에서 시작한다
 * (도움말은 두 점이 기준선의 끝점이라고만 적는다 — 결정). 전에는 늘 첫 점에서 두 점의 방향을 글자 축으로 삼아, 세로축으로 대칭한 정렬·맞춤 문자가
 * 제자리에 위아래가 뒤집혀 그려지고 거꾸로 쓴 글은 두 점 밖으로 나갔다.
 */
export function alignedRun(first: { x: number; y: number }, second: { x: number; y: number }, rotation: number, generation: number): { rot: number; start: { x: number; y: number } } {
  const dir = Math.atan2(second.y - first.y, second.x - first.x);
  if (!(generation & 2)) return { rot: dir, start: first };
  return Math.cos(dir - rotation) < 0 ? { rot: dir > 0 ? dir - Math.PI : dir + Math.PI, start: first } : { rot: dir, start: second };
}

export class TextEngine {
  /** 사용자가 불러온 SHX 글꼴(있으면 단선 대체 글꼴보다 먼저 쓴다) */
  shx: ShxLibrary | null = null;
  /** 어느 글꼴에도 없어 네모로 그린 글자들(813차) */
  readonly boxed = new Set<number>();

  constructor(private readonly lib: OutlineLibrary | null) {}

  private facesFor(font: string, ttfHint: boolean | null, bigFont = ''): Faces {
    const shx = ttfHint === null ? isShxFont(font) : !ttfHint;
    const lib = this.lib;
    const cjk = lib ? lib.cjkFaceOf(scriptOf(font, bigFont)) : null;
    const real = shx && this.shx?.size ? this.shx.face(font, bigFont) : null;
    // GDT 글꼴을 불러오지 않았으면 기하 공차 기호를 이 앱의 도형으로(소문자 a~z), 나머지 글자는 단선 대체 글꼴
    if (!real && isGdtFont(font)) {
      const chain: FontFace[] = [gdtFace, strokeFace];
      if (lib) chain.push(lib.capFace, cjk!);
      return { chain, primary: strokeFace, cjk };
    }
    if (real) {
      const chain: FontFace[] = [real, strokeFace];
      if (lib) chain.push(lib.capFace, cjk!);
      return { chain, primary: real.font ? real : strokeFace, cjk };
    }
    if (!lib) return { chain: [strokeFace], primary: strokeFace, cjk };
    if (shx) return { chain: [strokeFace, lib.capFace, cjk!], primary: strokeFace, cjk };
    const fam = latinFamilyOf(font);
    const latin = fam ? lib.latinFace(fam) : null;
    const chain = latin ? [latin, lib.capFace, cjk!] : [lib.capFace, cjk!];
    return { chain, primary: chain[0]!, cjk };
  }

  styleFont(style: TextStyle | undefined): string {
    if (!style) return 'txt';
    if (style.fontFamily) return style.fontFamily;
    return style.font || 'txt';
  }

  private pick(code: number, f: Faces): { geom: GlyphGeom; kind: 'stroke' | 'outline' } {
    if (code === 0xa0 || code === 9) code = 32;
    const r = this.pickGlyph(code, f);
    // 글리프가 나타내는 문자(PDF에 검색되는 문자를 쓸 때). 대체 글리프처럼 여러 문자가 같은 모양이면 문자를 모른다
    const ch = String.fromCodePoint(code);
    if (r.geom.ch === undefined) r.geom.ch = ch;
    else if (r.geom.ch !== ch) r.geom.ch = null;
    return r;
  }

  private pickGlyph(code: number, f: Faces): { geom: GlyphGeom; kind: 'stroke' | 'outline' } {
    const cjk = code >= 0x1100;
    for (const face of f.chain) {
      // 한글·한자는 큰 글꼴 크기(cjk)로, 라틴 보충 글자는 대문자 높이 크기(cap)로 찾는다
      if (this.lib && ((cjk && face === this.lib.capFace) || (!cjk && face === f.cjk && f.chain.includes(this.lib.capFace)))) continue;
      const g = face.glyph(code);
      if (g) return { geom: g, kind: face.kind };
    }
    if (code === 0x2205 || code === 0x2300) {
      const g = strokeFace.glyph(0xd8);
      if (g) return { geom: g, kind: 'stroke' };
    }
    const box = this.lib?.box(code);
    if (box) this.boxed.add(code);
    return { geom: strokeFace.glyph(code) ?? box ?? strokeFace.glyph(63)!, kind: 'stroke' };
  }

  /** 세로 문자: 글자마다 줄 가운데에 바로 세워 진행 방향으로 1.3 높이씩(첫 글자 위가 삽입점) */
  private verticalText(gl: { geom: GlyphGeom; kind: 'stroke' | 'outline' }[], at: { x: number; y: number }, h: number, wf: number, rot: number, oblique: number): TextLayout {
    const out: TextLayout = { glyphs: [], lines: [], minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    const dx = Math.cos(rot);
    const dy = Math.sin(rot);
    const step = 1.3 * h;
    const sh = Math.tan(oblique);
    gl.forEach((g, i) => {
      const cx = at.x + dx * (i + 1) * step;
      const cy = at.y + dy * (i + 1) * step;
      const ox = cx - (g.geom.advance * h * wf) / 2;
      out.glyphs.push({ geom: g.geom, kind: g.kind, m: [h * wf, 0, sh * h, h, ox, cy], color: null });
      grow(out, ox, cy);
      grow(out, ox + g.geom.advance * h * wf, cy + h);
    });
    if (!gl.length) grow(out, at.x, at.y);
    return out;
  }

  /** 단선 글꼴의 기준선 아래 깊이 */
  descentOf(font: string): number {
    return this.facesFor(font, null).primary.descent;
  }

  /**
   * TEXT·ATTRIB 한 줄. 결과 로컬 좌표는 OCS(정렬점 = 삽입점 또는 두 번째 정렬점)다.
   */
  layoutText(p: {
    text: string;
    insert: { x: number; y: number };
    alignPoint?: { x: number; y: number };
    height: number;
    rotation: number;
    widthFactor: number;
    oblique: number;
    generation: number;
    halign: number;
    valign: number;
    style?: TextStyle;
  }): TextLayout {
    const font = this.styleFont(p.style);
    const faces = this.facesFor(font, null, p.style?.bigFont);
    const codes = parseTextString(p.text);
    type G = { geom: GlyphGeom; kind: 'stroke' | 'outline'; x: number };
    const gl: G[] = [];
    const deco: { kind: number; x0: number; x1: number }[] = [];
    let x = 0;
    /** 기준선 아래로 내려가는 글자(g·j·p·q·y …)가 있는지 */
    let deep = false;
    const open = new Map<number, number>();
    for (const code of codes) {
      if (code === TOGGLE_UNDERLINE || code === TOGGLE_OVERLINE || code === TOGGLE_STRIKE) {
        const start = open.get(code);
        if (start === undefined) open.set(code, x);
        else {
          deco.push({ kind: code, x0: start, x1: x });
          open.delete(code);
        }
        continue;
      }
      const g = this.pick(code, faces);
      gl.push({ ...g, x });
      x += g.geom.advance;
      if (code < 0x1100 && g.geom.minY < -faces.primary.descent / 2 && LETTER.test(String.fromCodePoint(code))) deep = true;
    }
    for (const [kind, start] of open) deco.push({ kind, x0: start, x1: x });
    const width = x; // 문자 높이 단위
    let h = drawnTextHeight(p.height, p.style);
    let wf = p.widthFactor > 0 ? p.widthFactor : 1;
    let rot = p.rotation;
    let ax = p.insert.x;
    let ay = p.insert.y;
    let dx = 0;
    let dy = 0;
    const descent = faces.primary.descent;
    // 755차: 중간(M)은 내림 부분까지 든 글의 가운데, 중간 중심(MC)은 대문자 높이의 가운데(Autodesk TEXT 도움말). 내림 글자(g·j·p·q·y …)가 없으면
    // 두 자리가 같다(결정 — 도움말은 글에 내림 글자가 없을 때를 적지 않는다). 전에는 늘 MC와 같은 자리였다
    const middle = deep ? (1 - descent) / 2 : 0.5;
    const ha = p.halign;
    const va = p.valign;
    const second = p.alignPoint ?? p.insert;
    if (ha === 3 || ha === 5) {
      // 정렬(aligned)·맞춤(fit): 두 점 사이에 맞춘다.
      const vx = second.x - p.insert.x;
      const vy = second.y - p.insert.y;
      const len = Math.hypot(vx, vy);
      ax = p.insert.x;
      ay = p.insert.y;
      if (len > 1e-12 && width > 1e-12) {
        const run = alignedRun(p.insert, second, p.rotation, p.generation);
        rot = run.rot;
        ax = run.start.x;
        ay = run.start.y;
        if (ha === 3) h = len / (width * wf);
        else wf = len / (width * h);
      }
    } else if (ha !== 0 || va !== 0) {
      ax = second.x;
      ay = second.y;
      if (ha === 1 || ha === 4) dx = -width / 2;
      else if (ha === 2) dx = -width;
      if (ha === 4) dy = -middle;
      else if (va === 1) dy = descent;
      else if (va === 2) dy = -0.5;
      else if (va === 3) dy = -1;
    }
    // 세로 문자 스타일(STYLE 70 비트 4, SHX 글꼴만): 글자는 바로 세우고 삽입점부터 문자 진행 방향(보통 270°)으로 쌓는다
    if (p.style && (p.style.flags ?? 0) & 4 && isShxFont(font)) return this.verticalText(gl, p.insert, h, wf, rot, p.oblique || 0);
    const mx = p.generation & 2 ? -1 : 1;
    const my = p.generation & 4 ? -1 : 1;
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const sw = styleWeight(p.style);
    const sh = Math.tan((p.oblique || 0) + (sw.italic ? ITALIC_SLANT : 0));
    // (u, v)[높이 단위] → OCS
    const sx = h * wf;
    const sy = h;
    const base: Affine = affMul([c, s, -s, c, ax, ay], affMul([mx, 0, 0, my, 0, 0], [sx, 0, sh * sy, sy, sx * dx + sh * sy * dy, sy * dy]));
    const out: TextLayout = { glyphs: [], lines: [], minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity, middle };
    for (const g of gl) {
      const m = affMul(base, [1, 0, 0, 1, g.x, 0]);
      out.glyphs.push({ geom: g.geom, kind: g.kind, m, color: null });
      if (sw.bold && g.kind === 'outline') out.glyphs.push({ geom: g.geom, kind: g.kind, m: affMul(base, [1, 0, 0, 1, g.x + BOLD_SHIFT, 0]), color: null });
    }
    for (const d of deco) {
      const yy = d.kind === TOGGLE_UNDERLINE ? -0.2 : d.kind === TOGGLE_OVERLINE ? 1.2 : 0.5;
      const [x0, y0] = affApply(base, d.x0, yy);
      const [x1, y1] = affApply(base, d.x1, yy);
      out.lines.push({ x0, y0, x1, y1, color: null });
    }
    // 범위(근사)
    for (const [u, v] of [
      [0, -descent],
      [width, -descent],
      [width, 1],
      [0, 1],
    ] as const) {
      const [qx, qy] = affApply(base, u, v);
      grow(out, qx, qy);
    }
    return out;
  }

  /**
   * MTEXT. 결과 로컬 좌표: 삽입점이 원점, X축 = 문자 방향(도면 단위).
   */
  layoutMText(p: {
    text: string;
    height: number;
    width: number;
    attachment: number;
    lineSpacingStyle: number;
    lineSpacingFactor: number;
    style?: TextStyle;
    columns?: { count: number; width: number; gutter: number; heights: number[] };
    rectHeight?: number;
    background?: { scale: number };
    frame?: boolean;
    /** 문단 기본 정렬(1 왼쪽, 2 가운데, 3 오른쪽). 없으면 부착점을 따른다 */
    align?: number;
    /** 줄마다 글·자리를 `textLines`로도 돌려준다(분해 — 588차). 그리기는 주지 않는다 */
    textLines?: boolean;
  }): TextLayout {
    const h = drawnTextHeight(p.height, p.style);
    const styleFont = this.styleFont(p.style);
    const baseOblique = p.style?.oblique ?? 0;
    const sw = styleWeight(p.style);
    const baseWidth = p.style?.widthFactor && p.style.widthFactor > 0 ? p.style.widthFactor : 1;
    const paras = parseMText(p.text, { baseHeight: h });
    const W = p.columns && p.columns.count > 1 ? p.columns.width : p.width;

    type Item = {
      kind: 'g' | 'space' | 'stack' | 'tab';
      width: number;
      height: number;
      geom?: GlyphGeom;
      gkind?: 'stroke' | 'outline';
      style: RunStyle;
      sx: number;
      sy: number;
      stack?: { top: Item[]; bottom: Item[]; type: string; tw: number; bw: number };
      breakAfter: boolean;
      /** 글자 코드 포인트(줄 글 — textLines) */
      code?: number;
    };
    const facesCache = new Map<string, Faces>();
    const facesOf = (st: RunStyle): Faces => {
      const key = `${st.font}|${st.ttf}`;
      let f = facesCache.get(key);
      if (!f) {
        f = st.font ? this.facesFor(st.font, st.ttf) : this.facesFor(styleFont, null, p.style?.bigFont);
        facesCache.set(key, f);
      }
      return f;
    };
    const glyphItem = (code: number, st: RunStyle): Item => {
      const f = facesOf(st);
      const { geom, kind } = this.pick(code, f);
      const sy = h * st.height;
      const sx = sy * st.widthFactor * baseWidth;
      const isCjk = code >= 0x1100;
      return {
        kind: code === 32 || code === 0xa0 ? 'space' : 'g',
        width: geom.advance * sx * st.tracking,
        height: sy,
        geom,
        gkind: kind,
        style: st,
        sx,
        sy,
        breakAfter: code === 32 || isCjk,
        code,
      };
    };
    // 문단 → 항목
    const paraItems: { para: Paragraph; items: Item[] }[] = paras.map((para) => {
      const items: Item[] = [];
      for (const run of para.runs) {
        if (run.tab) {
          items.push({ kind: 'tab', width: h * 4, height: h * run.style.height, style: run.style, sx: 0, sy: 0, breakAfter: true });
          continue;
        }
        if (run.stack) {
          // 쌓은 글의 높이는 그 자리 높이 그대로다(755차): 「현재 문자의 70%」는 글에 \H0.7x;로 적힌다(Autodesk 스택 특성의 문자 크기, 치수는 DIMTFAC).
          // 전에는 여기서 또 0.7을 곱해 {\H0.7x;\S1/2;}이 0.49배, DIMTFAC 1인 공차가 0.7배로 그려졌다
          const hs = h * run.style.height;
          const top = run.stack.top.map((c) => glyphItem(c, run.style));
          const bottom = run.stack.bottom.map((c) => glyphItem(c, run.style));
          const tw = top.reduce((a, b) => a + b.width, 0);
          const bw = bottom.reduce((a, b) => a + b.width, 0);
          const width = run.stack.type === '#' ? tw + bw + hs * 0.3 : Math.max(tw, bw) + hs * 0.1;
          items.push({ kind: 'stack', width, height: h * run.style.height, style: run.style, sx: 0, sy: 0, stack: { top, bottom, type: run.stack.type, tw, bw }, breakAfter: false });
          continue;
        }
        for (const code of run.text) items.push(glyphItem(code, run.style));
      }
      return { para, items };
    });

    // 줄 나누기
    type Line = { items: Item[]; width: number; height: number; para: Paragraph; first: boolean };
    const lines: Line[] = [];
    for (const { para, items } of paraItems) {
      let cur: Line = { items: [], width: 0, height: 0, para, first: true };
      const limit = W > 0 ? W - para.indentLeft - para.indentRight : Infinity;
      const flush = () => {
        // 줄 끝 공백 제거
        while (cur.items.length && cur.items[cur.items.length - 1]!.kind === 'space') cur.width -= cur.items.pop()!.width;
        lines.push(cur);
        cur = { items: [], width: 0, height: 0, para, first: false };
      };
      let i = 0;
      while (i < items.length) {
        // 단어 = 다음 줄바꿈 기회까지
        let j = i;
        let ww = 0;
        while (j < items.length) {
          ww += items[j]!.width;
          if (items[j]!.breakAfter) {
            j++;
            break;
          }
          j++;
        }
        const indent = cur.first ? para.indentFirst : 0;
        // 낱말 뒤 빈칸·탭은 줄 폭에 들지 않는다(755차 — 줄 끝에서 버린다. 전에는 딱 맞는 낱말도 뒤 빈칸 때문에 다음 줄로 갔다)
        const end = items[j - 1]!;
        const blank = end.kind === 'space' || end.kind === 'tab';
        if (cur.items.length && !(blank && j === i + 1) && cur.width + ww - (blank ? end.width : 0) + indent > limit) {
          flush();
          // 줄 처음의 공백은 버린다
          while (i < j && items[i]!.kind === 'space') {
            ww -= items[i]!.width;
            i++;
          }
        }
        // 한 단어가 폭보다 길어도 자르지 않는다(AutoCAD MTEXT와 같다). 한글·한자는 글자마다 끊을 수 있다.
        for (let k = i; k < j; k++) {
          const it = items[k]!;
          // 탭은 다음 정지까지(\pt — 글머리 기호·번호 목록의 내어쓰기). 정한 정지가 없거나 다 지났으면 높이의 4배마다 있는 정지까지
          // (755차 — 전에는 정지가 없는 문단의 탭이 어디서나 높이의 4배만큼 가서 줄마다 뒤 글의 자리가 달랐다)
          if (it.kind === 'tab') {
            const pos = (cur.first ? para.indentFirst : 0) + para.indentLeft + cur.width;
            const si = para.tabs.findIndex((t) => t > pos + 1e-9);
            const stop = si >= 0 ? para.tabs[si]! : undefined;
            const type = si >= 0 ? (para.tabTypes?.[si] ?? 'l') : 'l';
            if (stop !== undefined && type !== 'l') {
              // 가운데·오른쪽 탭: 다음 탭(또는 문단 끝)까지의 글이 정지에 가운데·오른쪽 끝으로 맞는다
              let after = 0;
              for (let q = k + 1; q < items.length && items[q]!.kind !== 'tab'; q++) after += items[q]!.width;
              it.width = Math.max(0, stop - pos - (type === 'r' ? after : after / 2));
            } else it.width = stop !== undefined ? stop - pos : Math.max(h * 0.25, Math.ceil((pos + 1e-9) / (h * 4)) * h * 4 - pos);
          }
          cur.items.push(it);
          cur.width += it.width;
          cur.height = Math.max(cur.height, it.height);
        }
        i = j;
      }
      if (!cur.height) cur.height = h;
      flush();
    }

    const att = p.attachment >= 1 && p.attachment <= 9 ? p.attachment : 1;
    const col = (att - 1) % 3; // 0 왼, 1 가운데, 2 오른
    const row = Math.floor((att - 1) / 3); // 0 위, 1 가운데, 2 아래
    const maxLine = lines.reduce((a, l) => Math.max(a, l.width + (l.first ? l.para.indentFirst : 0) + l.para.indentLeft), 0);
    const boxW = W > 0 ? W : maxLine;
    const factor = p.lineSpacingFactor > 0 ? p.lineSpacingFactor : 1;
    // 기준선 위치
    const baselines: number[] = [];
    let y = 0;
    for (let k = 0; k < lines.length; k++) {
      const l = lines[k]!;
      if (k === 0) y = -l.height;
      else {
        const prevH = p.lineSpacingStyle === 2 ? h : Math.max(h, l.height);
        // 문단 줄 간격(\psm 배수·\pse 정확히)이 있으면 그것, 아니면 MTEXT 줄 간격
        const ls = l.para.lineSpacing;
        y -= ls ? (ls.kind === 'exact' ? ls.value : LINE_STEP * ls.value * prevH) : LINE_STEP * factor * prevH;
        // 문단 사이 간격(앞 문단의 뒤 간격 + 이 문단의 앞 간격)
        if (l.first) y -= (lines[k - 1]!.para.spaceAfter ?? 0) + (l.para.spaceBefore ?? 0);
      }
      baselines.push(y);
    }
    // 단(R2018 열). 높이 목록이 있으면(수동 높이 동적 단) 단마다 제 높이(0은 끝없이 — AutoCAD가 쓴 짝에서 마지막 단),
    // 없으면 정한 높이(정적 단·자동 높이 동적 단)
    const colCount = p.columns && p.columns.count > 1 ? p.columns.count : 1;
    const colHeights = colCount > 1 ? p.columns!.heights : [];
    const colHeight = colCount > 1 ? (colHeights.length ? Math.max(0, ...colHeights) : p.rectHeight || 0) : 0;
    const heightOf = (c: number) => (colHeights.length ? colHeights[c] || 0 : colHeight);
    const colOffsets: { dx: number; dy: number }[] = lines.map(() => ({ dx: 0, dy: 0 }));
    const colOf: number[] = lines.map(() => 0);
    let deepest = 0;
    if (colCount > 1) {
      let c = 0;
      let shift = 0;
      for (let k = 0; k < lines.length; k++) {
        const base = baselines[k]! + shift;
        // 단 높이를 넘거나 단 나누기(\N) 문단이 시작하면 다음 단
        const brk = lines[k]!.first && lines[k]!.para.columnBreak;
        const ch = heightOf(c);
        if (((ch > 0 && base < -ch) || brk) && c < colCount - 1 && k > 0) {
          c++;
          shift = -baselines[k]! - lines[k]!.height;
        }
        colOffsets[k] = { dx: c * (p.columns!.width + p.columns!.gutter), dy: shift };
        colOf[k] = c;
        deepest = Math.max(deepest, -(baselines[k]! + shift));
      }
    }
    const lastBase = lines.length ? baselines[lines.length - 1]! + colOffsets[lines.length - 1]!.dy : -h;
    const totalH = colCount > 1 && colHeight > 0 ? Math.max(colHeight, colHeights.length ? deepest : 0) : colCount > 1 ? deepest || -lastBase : -lastBase;
    const offX = col === 0 ? 0 : col === 1 ? -boxW / 2 : -boxW;
    const offY = row === 0 ? 0 : row === 1 ? totalH / 2 : totalH;

    const out: TextLayout = { glyphs: [], lines: [], minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    const emitItem = (it: Item, x: number, base: number) => {
      if (!it.geom || it.kind === 'space') return;
      const st = it.style;
      // 트루타입 굵게·기울임: \f의 |b1·|i1, 정하지 않았으면 문자 스타일
      const italic = (st.italic ?? (st.font ? false : sw.italic)) && it.gkind === 'outline';
      const bold = (st.bold ?? (st.font ? false : sw.bold)) && it.gkind === 'outline';
      const sh = Math.tan((st.oblique || 0) + baseOblique + (italic ? ITALIC_SLANT : 0));
      // \A 세로 정렬: 줄 높이 안에서
      const m: Affine = [it.sx, 0, sh * it.sy, it.sy, x, base];
      out.glyphs.push({ geom: it.geom, kind: it.gkind!, m, color: st.color });
      if (bold) out.glyphs.push({ geom: it.geom, kind: it.gkind!, m: [it.sx, 0, sh * it.sy, it.sy, x + it.sx * BOLD_SHIFT, base], color: st.color });
    };
    for (let k = 0; k < lines.length; k++) {
      const l = lines[k]!;
      const indent = l.para.indentLeft + (l.first ? l.para.indentFirst : 0);
      const align = l.para.align || p.align || col + 1;
      let x = indent;
      if (align === 2) x = indent + (boxW - indent - l.para.indentRight - l.width) / 2;
      else if (align === 3) x = boxW - l.para.indentRight - l.width;
      // 양쪽 정렬(4): 문단의 마지막 줄이 아니면 남는 폭을 낱말 사이 공백에 나눠 준다
      let spaceExtra = 0;
      if (align === 4 && W > 0 && lines[k + 1]?.para === l.para) {
        const gaps = l.items.filter((it) => it.kind === 'space').length;
        const extra = boxW - indent - l.para.indentRight - l.width;
        if (gaps && extra > 0) spaceExtra = extra / gaps;
      }
      x += offX + colOffsets[k]!.dx;
      const base = baselines[k]! + offY + colOffsets[k]!.dy;
      // 588차: 분해(explode.ts mtextToTexts)가 그림과 같은 줄을 받게 — 글은 항목 글자(빈칸·줄 바꿈 없는 빈칸 → ' ', 탭 → '\t',
      // 쌓기 → 위/아래 — 서식을 지운 글(plainText)의 쌓기 꼴과 같다). 589차: 서식 조각(runs)은 아래 항목 고리에서 채운다
      const txt = (its: readonly Item[]): string =>
        its.map((it) => (it.kind === 'space' ? ' ' : it.kind === 'tab' ? '\t' : it.stack ? `${txt(it.stack.top)}/${txt(it.stack.bottom)}` : it.code !== undefined ? String.fromCodePoint(it.code) : '')).join('');
      let tl: NonNullable<TextLayout['textLines']>[number] | undefined;
      let runKey = '';
      if (p.textLines) (out.textLines ??= []).push((tl = { text: txt(l.items), x, base, width: l.width, align, runs: [] }));
      let deco: { st: RunStyle; x0: number; x1: number }[] = [];
      for (const it of l.items) {
        let yb = base;
        if (it.style.valign === 1 && it.height < l.height) yb = base + (l.height - it.height) / 2;
        else if (it.style.valign === 2 && it.height < l.height) yb = base + (l.height - it.height);
        if (it.kind === 'stack' && it.stack) {
          const sk = it.stack;
          const hh = it.height;
          // 590차: 위·아래 글 첫 자리 [x, 기준선]과 선을 받아 둔다 — 분해(textLines 조각)가 그림과 같은 값으로 짓게
          let tp: [number, number];
          let bp: [number, number];
          let bar: TextLine | undefined;
          // 755차: 쌓은 글 전체(위 글 + 틈 + 아래 글)를 줄에 맞춘다 — \A 0이면 아래 글이 기준선에, 1이면 줄 높이의 가운데에, 2면 위 글의 위가 줄 위에
          // (Autodesk 스택 특성의 위치). 틈은 치수 문자 상자(edit/dim/textbox.ts — AutoCAD 치수 블록에서 잰 값)와 같다
          const gap = sk.type === '/' ? hh * 0.2 : sk.type === '^' ? hh * 0.15 : 0;
          const tall = 2 * hh + gap;
          const low = base + (it.style.valign === 1 ? (l.height - tall) / 2 : it.style.valign === 2 ? l.height - tall : 0);
          const high = low + hh + gap;
          let cx = sk.type === '#' ? x : x + (it.width - sk.tw) / 2;
          tp = [cx, high];
          for (const t of sk.top) {
            emitItem(t, cx, high);
            cx += t.width;
          }
          if (sk.type === '#') {
            // 빗금: 위 글 오른쪽 아래에서 아래 글 왼쪽 위로
            out.lines.push((bar = { x0: cx - hh * 0.1, y0: low, x1: cx + hh * 0.4, y1: low + tall, color: it.style.color }));
            cx += hh * 0.3;
          } else {
            cx = x + (it.width - sk.bw) / 2;
            if (sk.type === '/') out.lines.push((bar = { x0: x, y0: low + hh + gap / 2, x1: x + it.width, y1: low + hh + gap / 2, color: it.style.color }));
          }
          bp = [cx, low];
          for (const b of sk.bottom) {
            emitItem(b, cx, low);
            cx += b.width;
          }
          grow(out, x, low);
          grow(out, x + it.width, low + tall);
          if (tl) {
            // 위·아래 두 조각(빈 쪽은 분해가 건넘)과 선. 뒤 글자는 새 조각으로(쌓기 폭 뒤 자리)
            const st = it.style;
            tl.runs.push({ text: txt(sk.top), x: tp[0], base: tp[1], width: sk.tw, style: st }, { text: txt(sk.bottom), x: bp[0], base: bp[1], width: sk.bw, style: st });
            if (bar) (tl.lines ??= []).push({ ...bar });
            runKey = '';
          }
        } else {
          emitItem(it, x, yb);
        }
        const adv = it.width + (it.kind === 'space' ? spaceExtra : 0);
        if (tl && !it.stack) {
          // 589차: 서식 열쇠(TEXT로 나타낼 서식 — 그리기가 글리프를 달리 짓는 칸)가 바뀌면 새 조각 — 첫 자리 x·기준선 yb(\A 반영)·서식
          const s = it.style;
          const key = `${s.font}|${s.ttf}|${s.height}|${s.widthFactor}|${s.oblique}|${s.tracking}|${s.color?.aci}|${s.color?.rgb}|${s.valign}|${s.bold}|${s.italic}`;
          const r = tl.runs[tl.runs.length - 1];
          if (r && key === runKey) {
            r.text += txt([it]);
            r.width += adv;
          } else tl.runs.push({ text: txt([it]), x, base: yb, width: adv, style: s });
          runKey = key;
        }
        if (it.style.underline || it.style.overline || it.style.strike) deco.push({ st: it.style, x0: x, x1: x + adv });
        x += adv;
      }
      // 591차: 밑줄·윗줄·취소선 선은 분해(textLines 줄의 lines — 590차 쌓기 선과 같은 칸)도 받아 같은 끝점·색의 LINE으로 짓게 —
      // 그리기 값·차례(밑줄 → 윗줄 → 취소선)는 그대로
      for (const d of deco) {
        const ys: number[] = [];
        if (d.st.underline) ys.push(base - h * 0.2);
        if (d.st.overline) ys.push(base + l.height * 1.2);
        if (d.st.strike) ys.push(base + l.height * 0.5);
        for (const y of ys) {
          const ln: TextLine = { x0: d.x0, y0: y, x1: d.x1, y1: y, color: d.st.color };
          out.lines.push(ln);
          if (tl) (tl.lines ??= []).push({ ...ln });
        }
      }
      deco = [];
      grow(out, x, base - h * 0.34);
      grow(out, offX + indent + colOffsets[k]!.dx, base + l.height);
    }
    if (!lines.length) {
      grow(out, 0, 0);
    }
    const boxLeft = offX;
    const boxRight = offX + boxW * (colCount > 1 ? colCount : 1) + (colCount > 1 ? p.columns!.gutter * (colCount - 1) : 0);
    const boxTop = offY;
    const boxBottom = offY - totalH;
    if (p.background) {
      // 여백 = (배율 − 1) × 문자 높이(사방) — 공개된 R2013·R2010 DXF의 틀 폴리선: 높이 1·1.5에서 배율 1.5의 여백이 0.5·0.75(io/mtextframe.ts).
      // 716차 전에는 그 반이라 배경·틀이 AutoCAD보다 좁았다
      const mgn = Math.max(0, (p.background.scale - 1) * h);
      out.background = [boxLeft - mgn, boxBottom - mgn, (W > 0 ? boxRight : Math.max(boxRight, out.maxX)) + mgn, boxTop + mgn];
    }
    if (p.frame) out.frame = true;
    grow(out, boxLeft, boxTop);
    grow(out, boxRight, boxBottom);
    if (colCount > 1) {
      // 문단마다 첫 줄의 단(R2018 → R2013 저장이 단 객체로 나눌 때 쓴다)
      const idx = new Map<(typeof paras)[number], number>();
      paras.forEach((q, i) => idx.set(q, i));
      const pc = paras.map(() => -1);
      let used = 0;
      for (let k = 0; k < lines.length; k++) {
        const i = idx.get(lines[k]!.para)!;
        if (pc[i]! < 0) pc[i] = colOf[k]!;
        used = Math.max(used, colOf[k]! + 1);
      }
      out.paraColumns = pc;
      out.columnsUsed = used;
    }
    return out;
  }
}

function grow(o: TextLayout, x: number, y: number): void {
  if (x < o.minX) o.minX = x;
  if (x > o.maxX) o.maxX = x;
  if (y < o.minY) o.minY = y;
  if (y > o.maxY) o.maxY = y;
}

/** 문자 배치를 꺾은선·삼각형으로 내보낸다(로컬 → 월드 변환을 받는다). */
export interface GlyphSink {
  stroke(pts: number[]): void;
  fill(tris: number[]): void;
}
