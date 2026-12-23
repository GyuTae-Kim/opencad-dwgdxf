/**
 * PDF 페이지의 벡터 내용 뽑기(PDFIMPORT용). pdf.js(Apache-2.0)의 연산 목록을 따라가며 변환 행렬을 쌓고,
 * 경로(직선·베지에)와 칠하기 방식·색·선 두께, 그리고 문자를 보이는 쪽의 좌표(왼쪽 아래 원점, 1/72인치, y 위)로 모은다.
 * 761차: 쪽의 상자·/Rotate·/UserUnit, 폼의 상자와 자르기 경로, 점선·투명도·PDF 도면층, 글의 상태(ISO 32000 8·9장)를 따른다.
 * 이 모듈은 PDF를 가져올 때만 불러온다.
 */
import { AnnotationMode, OPS } from 'pdfjs-dist';
import { type PdfFont, type PdfPageData, type PdfSeg, type PdfShape, type PdfSubpath, type PdfText, noneSkipped } from '../edit/pdfimport';
import { Region, chainOf, flatten } from '../edit/pdfgeom';
import { type Tile, type TileLine, repeatTile } from '../edit/pdftile';
import { capRatio } from '../text/fonts';
import { openPdf } from './pdfraster';

// 변환도 이 조각에 함께 둔다(PDF를 가져올 때만 받는다)
export { pdfLayerRecords, pdfLinetypeRecords, pdfStyleRecords, pdfToEntities } from '../edit/pdfimport';

type M = [number, number, number, number, number, number];
const I: M = [1, 0, 0, 1, 0, 0];
// DrawOPS(pdf.js 경로 자료): moveTo 0, lineTo 1, curveTo 2, quadraticCurveTo 3, closePath 4
const D_MOVE = 0;
const D_LINE = 1;
const D_CURVE = 2;
const D_QUAD = 3;
const D_CLOSE = 4;

function mul(a: M, b: M): M {
  // a ∘ b: b를 먼저, 그다음 a
  return [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
}

/** pdf.js가 CMYK의 먹 100%(0 0 0 1 k)에 주는 색. 도면의 검은 선·글이 흔히 이 색이라 검정으로 되돌린다 */
const K100 = 0x2c2e35;

function hex(v: unknown): number {
  if (typeof v === 'string' && /^#?[0-9a-f]{6}$/i.test(v)) {
    const rgb = parseInt(v.replace('#', ''), 16);
    return rgb === K100 ? 0 : rgb;
  }
  return 0;
}

const STROKE = new Set<number>([OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
const EVEN_ODD = new Set<number>([OPS.eoFill, OPS.eoFillStroke, OPS.closeEOFillStroke]);
const FILL = new Set<number>([OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke, OPS.rawFillPath]);

function decodePath(data: ArrayLike<number>, m: M): PdfSubpath[] {
  const out: PdfSubpath[] = [];
  const T = (x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  let cur: PdfSubpath | null = null;
  let lx = 0;
  let ly = 0;
  for (let i = 0; i < data.length; ) {
    const op = data[i++];
    if (op === D_MOVE) {
      const [x, y] = T(data[i++]!, data[i++]!);
      cur = { x0: x, y0: y, segs: [], closed: false };
      out.push(cur);
      lx = x;
      ly = y;
    } else if (op === D_LINE) {
      const [x, y] = T(data[i++]!, data[i++]!);
      if (!cur) out.push((cur = { x0: lx, y0: ly, segs: [], closed: false }));
      cur.segs.push({ k: 'L', x, y });
      lx = x;
      ly = y;
    } else if (op === D_CURVE) {
      const [x1, y1] = T(data[i++]!, data[i++]!);
      const [x2, y2] = T(data[i++]!, data[i++]!);
      const [x, y] = T(data[i++]!, data[i++]!);
      if (!cur) out.push((cur = { x0: lx, y0: ly, segs: [], closed: false }));
      cur.segs.push({ k: 'C', x1, y1, x2, y2, x, y } as PdfSeg);
      lx = x;
      ly = y;
    } else if (op === D_QUAD) {
      // 2차 → 3차
      const [qx, qy] = T(data[i++]!, data[i++]!);
      const [x, y] = T(data[i++]!, data[i++]!);
      if (!cur) out.push((cur = { x0: lx, y0: ly, segs: [], closed: false }));
      cur.segs.push({ k: 'C', x1: lx + ((qx - lx) * 2) / 3, y1: ly + ((qy - ly) * 2) / 3, x2: x + ((qx - x) * 2) / 3, y2: y + ((qy - y) * 2) / 3, x, y });
      lx = x;
      ly = y;
    } else if (op === D_CLOSE) {
      if (cur) {
        cur.closed = true;
        lx = cur.x0;
        ly = cur.y0;
        // 닫은 뒤 m 없이 이어지는 선은 시작점에서 새로 시작한다
        cur = null;
      }
    } else break;
  }
  return out.filter((p) => p.segs.length > 0);
}

/** 기본 글꼴 이름과 PDF가 쓰는 이름(굵게·기울임 꼬리는 따로 본다) */
const FAMILY: [RegExp, string][] = [
  [/^(arial|helvetica|arimo|liberation ?sans)/i, 'Arial'],
  [/^(times|tinos|liberation ?serif)/i, 'Times New Roman'],
  [/^(courier|cousine|liberation ?mono)/i, 'Courier New'],
  [/^(malgun ?gothic|맑은 ?고딕)/i, '맑은 고딕'],
];

/** PDF 글꼴 이름 → 글꼴 가족·굵게·기울임(부분 글꼴의 앞 여섯 글자와 꾸밈 꼬리를 뗀다) */
export function pdfFontOf(name: string, bold = false, italic = false): PdfFont {
  const raw = name.replace(/^[A-Z]{6}\+/, '');
  const b = bold || /bold|black|heavy/i.test(raw);
  const i = italic || /italic|oblique/i.test(raw);
  const known = FAMILY.find(([re]) => re.test(raw));
  const plain = raw
    .replace(/[-,](regular|roman|book|medium|light|bold|black|heavy|italic|oblique|it|mt|ps|semi|demi|extra)+$/i, '')
    .replace(/(PS)?MT$/, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .trim();
  return { family: known?.[1] ?? (plain || 'Arial'), bold: b, italic: i };
}

/** 글자 하나(글꼴 해석기가 준 것) */
interface Glyph {
  originalCharCode?: number;
  unicode?: string;
  width?: number;
  isSpace?: boolean;
  vmetric?: number[] | null;
}

/** 글꼴(pdf.js FontFaceObject — 쓰는 칸만) */
interface FontInfo {
  name?: string;
  bold?: boolean;
  italic?: boolean;
  vertical?: boolean;
  isType3Font?: boolean;
  bbox?: number[] | null;
  fontMatrix?: number[] | null;
  defaultVMetrics?: number[] | null;
  /** fontExtraProperties를 켜야 온다 */
  toUnicode?: { _map?: ArrayLike<string | number | undefined> } | null;
}

/**
 * 한 쪽에서 무늬 타일로 놓을 선 토막의 상한. 아주 촘촘한 무늬(A4를 채운 칸이 1포인트 아래쯤)는 눈에는 회색 면인데 선은 수백만이 된다 — 넘는 무늬는
 * 다른 무늬처럼 가져오지 않고 센다
 */
const TILE_BUDGET = 1_000_000;

interface State {
  m: M;
  /** 무늬 행렬이 기대는 좌표: 쪽 또는 폼의 처음 좌표(ISO 32000 8.7.2) */
  home: M;
  /** 채움 무늬가 선만으로 된 타일이면 그것 */
  tile: Tile | null;
  stroke: number;
  fill: number;
  strokeA: number;
  fillA: number;
  /** 투명 묶음에 걸린 불투명도 */
  groupA: number;
  /** 채움·선이 무늬나 음영(색이 아님) */
  fillPattern: boolean;
  strokePattern: boolean;
  width: number;
  cap: number;
  dash: number[];
  clips: readonly Region[];
  font: string;
  size: number;
  tc: number;
  tw: number;
  th: number;
  leading: number;
  rise: number;
  mode: number;
}

const START: State = { m: I, home: I, tile: null, stroke: 0, fill: 0, strokeA: 1, fillA: 1, groupA: 1, fillPattern: false, strokePattern: false, width: 1, cap: 0, dash: [], clips: [], font: '', size: 0, tc: 0, tw: 0, th: 1, leading: 0, rise: 0, mode: 0 };

/** 쪽의 PDF 사용자 좌표 → 보이는 쪽(왼쪽 아래가 원점, 1/72인치): 상자의 시작, /Rotate(시계 방향), /UserUnit */
export function pageMatrix(view: readonly number[], rotate: number, userUnit: number): { m: M; width: number; height: number } {
  const [x0, y0, x1, y1] = view as [number, number, number, number];
  const u = userUnit > 0 ? userUnit : 1;
  const w = (x1 - x0) * u;
  const h = (y1 - y0) * u;
  switch (((rotate % 360) + 360) % 360) {
    case 90:
      return { m: [0, -u, u, 0, -y0 * u, x1 * u], width: h, height: w };
    case 180:
      return { m: [-u, 0, 0, -u, x1 * u, y1 * u], width: w, height: h };
    case 270:
      return { m: [0, u, -u, 0, y1 * u, -x0 * u], width: h, height: w };
    default:
      return { m: [u, 0, 0, u, -x0 * u, -y0 * u], width: w, height: h };
  }
}

const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC]/;
/** 오른쪽에서 왼쪽으로 쓰는 글: PDF는 보이는 차례로 적으니 읽는 차례로 되돌린다(숫자·라틴 낱말은 그대로) */
function logical(chars: string[]): string {
  if (!chars.some((c) => RTL.test(c))) return chars.join('');
  return chars
    .reverse()
    .join('')
    .replace(/[0-9A-Za-z][0-9A-Za-z.,:/%-]*[0-9A-Za-z]/g, (m) => [...m].reverse().join(''));
}

/** 글 한 토막(같은 글꼴·크기·방향으로 이어진 글자들) */
interface Run {
  chars: string[];
  /** 글 좌표 → 쪽 */
  m: M;
  key: string;
  /** 시작·끝(글 좌표, 폭 배율을 건 값) */
  x0: number;
  x1: number;
  y: number;
  /** 글꼴이 준 폭의 합(폭 배율을 건 값) — 글자 간격을 폭 비율로 옮기는 데 쓴다 */
  natural: number;
  /** 마지막 글자 뒤의 글자 간격 */
  tail: number;
  st: State;
  font: FontInfo;
  layer?: string;
}

export interface PdfReadOptions {
  /** 그은 선만 읽는다(밑그림의 객체 스냅 — 765차). 글 · 채움 · 무늬 · 그림은 뺀다 */
  strokes?: boolean;
  /** 끌 PDF 도면층. 있으면(빈 모음도) 나머지는 모두 켠다, 없으면 PDF 기본 표시 — 밑그림을 그리는 rasterPage와 같다 */
  hidden?: ReadonlySet<string>;
  /** 문서가 없는 워커에서 부를 때 앱의 주소 */
  base?: string;
}

/** 선만 읽을 때 pdf.js에 주는 것: 글꼴을 화면에 올리지 않고 그림을 풀지 않는다 */
const STROKES_ONLY = { disableFontFace: true, useSystemFonts: false, maxImageSize: 0, verbosity: 0 };

/** PDF 파일의 한 쪽(1부터)을 뽑는다. 쪽 수도 돌려준다 */
export async function extractPdfPage(data: Uint8Array, pageNo: number, opt: PdfReadOptions = {}): Promise<{ page: PdfPageData; pages: number }> {
  const { pdf, close } = await openPdf(data, opt.strokes ? { ...STROKES_ONLY, ...(opt.base ? { useWorkerFetch: true } : {}) } : { fontExtraProperties: true }, opt.base);
  try {
    const pages = pdf.numPages;
    const page = await pdf.getPage(Math.min(Math.max(1, pageNo), pages));
    try {
      const base = pageMatrix(page.view as number[], page.rotate, page.userUnit);
      // 주석(마크업)은 가져오지 않는다 — PDFIMPORT 도움말 "Markups are not imported."
      const ops = await page.getOperatorList({ annotationMode: AnnotationMode.DISABLE });
      const oc = await pdf.getOptionalContentConfig();
      if (opt.hidden) for (const [id] of oc as Iterable<[string, unknown]>) oc.setVisibility(id, !opt.hidden.has(String(id)));
      const fonts = new Map<string, FontInfo>();
      for (let k = 0; !opt.strokes && k < ops.fnArray.length; k++)
        if (ops.fnArray[k] === OPS.setFont) {
          const id = String((ops.argsArray[k] as unknown[])[0]);
          if (!fonts.has(id)) fonts.set(id, ((await new Promise((done) => page.commonObjs.get(id, done))) ?? {}) as FontInfo);
        }
      return { page: readOps(ops, base, fonts, oc as unknown as OcConfig, opt.strokes), pages };
    } finally {
      page.cleanup();
    }
  } finally {
    await close();
  }
}

interface OcConfig {
  isVisible(group: unknown): boolean;
  getGroup(id: string): { name?: string | null } | null;
}

/** 연산 목록 → 경로·글. 그래픽 상태를 쌓아 가며 쪽 좌표로 옮긴다. strokes면 그은 선만 */
function readOps(ops: { fnArray: ArrayLike<number>; argsArray: ArrayLike<unknown> }, base: { m: M; width: number; height: number }, fonts: Map<string, FontInfo>, oc: OcConfig, strokes = false): PdfPageData {
  const shapes: PdfShape[] = [];
  const texts: PdfText[] = [];
  const skipped = noneSkipped();
  const pageBox = new Region([[0, 0, base.width, 0, base.width, base.height, 0, base.height]], false);
  let st: State = { ...START, m: base.m, home: base.m, clips: [pageBox] };
  let tileBudget = TILE_BUDGET;
  const stack: State[] = [];
  // 선택 내용(도면층): 겹친 표시의 보임과 이름
  const marks: { visible: boolean; name?: string }[] = [];
  let off = 0;
  const layerName = () => {
    for (let i = marks.length - 1; i >= 0; i--) if (marks[i]!.name) return marks[i]!.name;
    return undefined;
  };
  // 부드러운 가림막(SMask)으로만 쓰는 묶음은 그림이 아니다
  let mask = 0;
  let groupBox: number[] | null = null;
  let pendingClip: 0 | 1 | 2 = 0;
  let tm: M = I;
  let tx = 0;
  let ty = 0;
  let lx = 0;
  let ly = 0;
  let run: Run | null = null;

  const addClip = (loops: number[][], evenOdd: boolean) => {
    // 비어 있는 자르기는 모두 숨긴다
    const r = new Region(loops.length ? loops : [[0, 0, 0, 0, 0, 0]], evenOdd);
    const c = st.clips;
    // 앞의 영역을 통째로 품는 네모는 더 자르지 않는다
    if (r.rect && c.some((q) => q.minX >= r.minX - 1e-9 && q.maxX <= r.maxX + 1e-9 && q.minY >= r.minY - 1e-9 && q.maxY <= r.maxY + 1e-9)) return;
    // 네모끼리는 겹친 네모 하나로
    const k = r.rect ? c.findIndex((q) => q.rect) : -1;
    if (k < 0) st.clips = [...c, r];
    else {
      const q = c[k]!;
      const x0 = Math.max(q.minX, r.minX);
      const y0 = Math.max(q.minY, r.minY);
      const x1 = Math.max(x0, Math.min(q.maxX, r.maxX));
      const y1 = Math.max(y0, Math.min(q.maxY, r.maxY));
      st.clips = c.map((o, i) => (i === k ? new Region([[x0, y0, x1, y0, x1, y1, x0, y1]], false) : o));
    }
  };
  const boxLoop = (b: ArrayLike<number>, m: M): number[] => {
    const l: number[] = [];
    for (const [x, y] of [
      [b[0]!, b[1]!],
      [b[2]!, b[1]!],
      [b[2]!, b[3]!],
      [b[0]!, b[3]!],
    ] as const)
      l.push(m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]);
    return l;
  };
  /** 고리가 보이는 곳에 걸치는지(상자로 어림) */
  const seen = (l: readonly number[]) => {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (let i = 0; i + 1 < l.length; i += 2) {
      x0 = Math.min(x0, l[i]!);
      x1 = Math.max(x1, l[i]!);
      y0 = Math.min(y0, l[i + 1]!);
      y1 = Math.max(y1, l[i + 1]!);
    }
    return st.clips.every((c) => c.minX < x1 && c.maxX > x0 && c.minY < y1 && c.maxY > y0);
  };
  const scaleOf = (m: M) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));

  // --- 글
  const endRun = () => {
    const r = run;
    run = null;
    if (!r) return;
    while (r.chars.length && !r.chars[r.chars.length - 1]!.trim()) r.chars.pop();
    if (!r.chars.length) return;
    // 글 좌표의 X·Y 방향(크기 1 = 글꼴 크기)에서 방향·높이·폭 비율·기울기
    const f = r.st.size;
    const m = r.m;
    const ax = m[0];
    const ay = m[1];
    const len = Math.hypot(ax, ay);
    const det = m[0] * m[3] - m[1] * m[2];
    if (!(len > 0) || !det) return;
    const up = det / len;
    const lean = (m[0] * m[2] + m[1] * m[3]) / len;
    // 음의 글꼴 크기는 글자를 두 방향으로 뒤집는다(= 반 바퀴)
    const flip = f < 0;
    const cap = r.font.isType3Font ? type3Cap(r.font) : capRatio(r.font.name ? pdfFontOf(r.font.name).family : '');
    const width = r.x1 - r.x0 - r.tail;
    const spread = r.natural > 0 && width > 0 && Math.abs(width / r.natural - 1) > 5e-3 ? width / r.natural : 1;
    texts.push({
      str: logical(r.chars),
      x: m[0] * r.x0 + m[2] * r.y + m[4],
      y: m[1] * r.x0 + m[3] * r.y + m[5],
      height: Math.abs(f * up) * cap,
      rotation: Math.atan2(ay, ax) + (flip ? Math.PI : 0),
      // 보이지 않는 글에 남은 색은 앞의 그림이 쓴 색일 뿐이다
      rgb: (r.st.mode & 3) === 3 ? 0 : textFill(r.st) ? r.st.fill : r.st.stroke,
      widthFactor: Math.round(((len / Math.abs(up)) * Math.abs(r.st.th) * spread) * 1e6) / 1e6,
      oblique: Math.abs(lean) < 1e-6 * len ? 0 : Math.atan2(lean, Math.abs(up)) * (up < 0 ? -1 : 1),
      generation: (up < 0 ? 4 : 0) | (r.st.th < 0 ? 2 : 0),
      alpha: (textFill(r.st) ? r.st.fillA : r.st.strokeA) * r.st.groupA,
      ...(r.layer ? { layer: r.layer } : {}),
      ...(r.font.isType3Font ? {} : { font: pdfFontOf(r.font.name ?? '', r.font.bold, r.font.italic) }),
      ...((r.st.mode & 3) === 3 ? { hidden: true } : {}),
    });
  };
  const show = (glyphs: (Glyph | number)[]) => {
    const font = fonts.get(st.font) ?? {};
    const map = font.toUnicode?._map;
    const wide = (font.fontMatrix?.[0] ?? 0.001) * st.size;
    const m = mul(st.m, tm);
    const vertical = !!font.vertical;
    const em = Math.abs(st.size) * Math.abs(st.th);
    let bad = false;
    let gone = false;
    for (const g of glyphs) {
      if (typeof g === 'number') {
        if (vertical) ty -= (g * st.size) / 1000;
        else tx -= ((g * st.size) / 1000) * st.th;
        continue;
      }
      const w = (g.width ?? 0) * wide;
      const gap = (g.isSpace ? st.tw : 0) + st.tc;
      const code = g.originalCharCode;
      // 유니코드 대응표에 없는 글자는 pdf.js가 글자 번호를 그대로 준다 — 그것을 글이라고 넣지 않는다
      const known = map === undefined ? !font.toUnicode : code !== undefined && map[code] !== undefined;
      let ch = g.unicode ?? '';
      if (/[\uFB00-\uFB06]/.test(ch)) ch = ch.normalize('NFKC');
      ch = ch.replace(/[\u00A0\u2000-\u200A]/g, ' ').replace(/[\u0000-\u001F\u007F\u200B\uFEFF]/g, '');
      const x = tx;
      const y = ty + st.rise;
      if (vertical) {
        const vm = g.vmetric ?? font.defaultVMetrics ?? [-1000, 0, 880];
        // 세로쓰기는 글자마다 따로 둔다
        endRun();
        if (ch.trim()) place(ch, known, x - (g.vmetric ? vm[1]! : (g.width ?? 0) / 2) * wide * st.th, y - vm[2]! * wide, w * st.th, 0, m, font);
        endRun();
        ty += vm[0]! * wide - gap;
      } else {
        place(ch, known, x, y, w * st.th, gap * st.th, m, font);
        tx += (w + gap) * st.th;
      }
    }
    if (bad) skipped.unreadable++;
    if (gone) skipped.off++;

    function place(ch: string, ok: boolean, x: number, y: number, w: number, gap: number, at: M, f: FontInfo): void {
      if (off) {
        if (ch.trim()) gone = true;
        return;
      }
      const alpha = (textFill(st) ? st.fillA : st.strokeA) * st.groupA;
      if (!ch.trim() && !run) return;
      if ((!ok && ch.trim()) || /[\uE000-\uF8FF\uFFFD]/.test(ch)) {
        if ((st.mode & 3) !== 3 && alpha > 0) bad = true;
        endRun();
        return;
      }
      const key = `${st.font}|${st.size}|${st.th}|${st.mode}|${textFill(st) ? st.fill : st.stroke}|${alpha}|${layerName() ?? ''}`;
      if (run && (run.key !== key || !follow(run, at))) endRun();
      if (run) {
        // 앞 글자 끝과의 틈(글 좌표): 낱말 사이면 빈칸 하나, 한 글자 폭이 넘으면 다른 글로 나눈다
        const d = x - run.x1;
        if (Math.abs(y - run.y) > 0.05 * Math.abs(st.size) || d > em || d < -0.3 * em) endRun();
        else {
          if (d > 0.15 * em && run.chars[run.chars.length - 1] !== ' ' && ch !== ' ') run.chars.push(' ');
          run.natural += d;
        }
      }
      if (!run) {
        if (!ch.trim()) return;
        const box = boxLoop([x, y - 0.2 * Math.abs(st.size), x + w, y + 0.8 * Math.abs(st.size)], at);
        if (!seen(box) || !(alpha > 0)) return;
        run = { chars: [], m: at, key, x0: x, x1: x, y, natural: 0, tail: 0, st: { ...st }, font: f, ...(layerName() ? { layer: layerName()! } : {}) };
      }
      if (ch) run.chars.push(ch);
      run.x1 = x + w + gap;
      run.natural += w;
      run.tail = gap;
    }
  };
  /** 앞 토막에 이어지는 글인지: 같은 방향·크기이면 앞 토막의 글 좌표로 옮겨 본다 */
  const follow = (r: Run, at: M): boolean => {
    const a = r.m;
    const e = 1e-4 * (Math.abs(a[0]) + Math.abs(a[1]) + Math.abs(a[2]) + Math.abs(a[3]));
    for (let i = 0; i < 4; i++) if (Math.abs(a[i]! - at[i]!) > e) return false;
    if (a[4] === at[4] && a[5] === at[5]) return true;
    // 새 원점을 앞 토막의 글 좌표로(같은 줄이면 이어 붙인다)
    const det = a[0] * a[3] - a[1] * a[2];
    if (!det) return false;
    const dx = a[4] - at[4];
    const dy = a[5] - at[5];
    const sx = (a[3] * dx - a[2] * dy) / det;
    const sy = (a[0] * dy - a[1] * dx) / det;
    r.m = at;
    r.x0 += sx;
    r.x1 += sx;
    r.y += sy;
    return true;
  };

  for (let k = 0; k < ops.fnArray.length; k++) {
    const fn = ops.fnArray[k]!;
    const args = (ops.argsArray[k] ?? []) as unknown[];
    if (mask) {
      if (fn === OPS.beginGroup) mask++;
      else if (fn === OPS.endGroup) mask--;
      continue;
    }
    switch (fn) {
      case OPS.save:
        stack.push({ ...st });
        break;
      case OPS.restore:
        st = stack.pop() ?? st;
        break;
      case OPS.transform:
        st.m = mul(st.m, args as unknown as M);
        break;
      case OPS.beginGroup: {
        const g = args[0] as { smask?: unknown; bbox?: ArrayLike<number> | null } | undefined;
        if (g?.smask) {
          mask = 1;
          break;
        }
        stack.push({ ...st });
        groupBox = g?.bbox ? Array.from(g.bbox) : null;
        st.groupA *= st.fillA;
        st.fillA = st.strokeA = 1;
        break;
      }
      case OPS.endGroup:
        st = stack.pop() ?? st;
        break;
      case OPS.paintFormXObjectBegin: {
        stack.push({ ...st });
        const fm = args[0] as ArrayLike<number> | null;
        if (fm && fm.length === 6) st.m = mul(st.m, fm as unknown as M);
        const box = (args[1] as ArrayLike<number> | null) ?? groupBox;
        groupBox = null;
        st.home = st.m;
        if (box && box.length === 4) addClip([boxLoop(box, st.m)], false);
        break;
      }
      case OPS.paintFormXObjectEnd:
        st = stack.pop() ?? st;
        break;
      case OPS.setLineWidth:
        st.width = Number(args[0]) || 0;
        break;
      case OPS.setLineCap:
        st.cap = Number(args[0]) || 0;
        break;
      case OPS.setDash:
        st.dash = Array.from((args[0] as number[]) ?? []);
        break;
      case OPS.setGState:
        for (const kv of (args[0] as [string, unknown][]) ?? []) {
          if (!Array.isArray(kv)) continue;
          const [name, v] = kv;
          if (name === 'LW') st.width = Number(v) || 0;
          else if (name === 'LC') st.cap = Number(v) || 0;
          else if (name === 'D') st.dash = Array.from(((v as unknown[])?.[0] as number[]) ?? []);
          else if (name === 'CA') st.strokeA = Number(v);
          else if (name === 'ca') st.fillA = Number(v);
          else if (name === 'Font') {
            st.font = String((v as unknown[])[0]);
            st.size = Number((v as unknown[])[1]) || 0;
          }
        }
        break;
      case OPS.setStrokeRGBColor:
        st.stroke = hex(args[0]);
        st.strokePattern = false;
        break;
      case OPS.setFillRGBColor:
        st.fill = hex(args[0]);
        st.fillPattern = false;
        break;
      case OPS.setStrokeColorN:
      case OPS.setStrokeTransparent:
        st.strokePattern = true;
        break;
      case OPS.setFillColorN:
      case OPS.setFillTransparent:
        st.fillPattern = true;
        st.tile = fn === OPS.setFillColorN && !strokes ? readTile(args, st.home) : null;
        break;
      case OPS.beginMarkedContentProps:
      case OPS.beginMarkedContent: {
        const group = fn === OPS.beginMarkedContentProps && args[0] === 'OC' ? (args[1] as { type?: string; id?: string; ids?: string[] } | null) : null;
        const visible = !group || oc.isVisible(group);
        const id = group?.id ?? (group?.ids?.length === 1 ? group.ids[0] : undefined);
        const name = id ? (oc.getGroup(id)?.name ?? undefined) : undefined;
        marks.push(name ? { visible, name } : { visible });
        if (!visible) off++;
        break;
      }
      case OPS.endMarkedContent:
        if (marks.pop()?.visible === false) off--;
        break;
      case OPS.clip:
        pendingClip = 1;
        break;
      case OPS.eoClip:
        pendingClip = 2;
        break;
      case OPS.constructPath: {
        const op = Number(args[0]);
        const raw = (args[1] as unknown[])?.[0];
        const subpaths = raw && typeof (raw as ArrayLike<number>).length === 'number' ? decodePath(raw as ArrayLike<number>, st.m) : [];
        paint(op, subpaths);
        // 자르기는 그 경로를 칠한 다음부터 걸린다
        if (pendingClip) addClip(subpaths.map((p) => flatten(chainOf({ ...p, closed: true }))).filter((l) => l.length >= 6), pendingClip === 2);
        pendingClip = 0;
        break;
      }
      case OPS.shadingFill:
        if (off) skipped.off++;
        else skipped.patterns++;
        break;
      case OPS.paintImageXObject:
      case OPS.paintInlineImageXObject:
      case OPS.paintImageMaskXObject:
      case OPS.paintSolidColorImageMask: {
        const l = boxLoop([0, 0, 1, 1], st.m);
        if (off) skipped.off++;
        else if (!seen(l)) break;
        // 한 화소짜리 가림막은 네모 채우기다
        else if (fn === OPS.paintSolidColorImageMask && !st.fillPattern) paint(OPS.fill, [{ x0: l[0]!, y0: l[1]!, segs: [2, 4, 6].map((i) => ({ k: 'L' as const, x: l[i]!, y: l[i + 1]! })), closed: true }]);
        else skipped.images++;
        break;
      }
      case OPS.beginText:
        endRun();
        tm = I;
        tx = ty = lx = ly = 0;
        break;
      case OPS.endText:
        break;
      case OPS.setCharSpacing:
        st.tc = Number(args[0]) || 0;
        break;
      case OPS.setWordSpacing:
        st.tw = Number(args[0]) || 0;
        break;
      case OPS.setHScale:
        st.th = (Number(args[0]) || 100) / 100;
        break;
      case OPS.setLeading:
        st.leading = Number(args[0]) || 0;
        break;
      case OPS.setTextRise:
        st.rise = Number(args[0]) || 0;
        break;
      case OPS.setTextRenderingMode:
        st.mode = Number(args[0]) || 0;
        break;
      case OPS.setFont:
        st.font = String(args[0]);
        st.size = Number(args[1]) || 0;
        break;
      case OPS.setTextMatrix: {
        const v = (args.length === 1 ? args[0] : args) as ArrayLike<number>;
        tm = [v[0]!, v[1]!, v[2]!, v[3]!, v[4]!, v[5]!];
        tx = ty = lx = ly = 0;
        break;
      }
      case OPS.moveText:
      case OPS.setLeadingMoveText:
        if (fn === OPS.setLeadingMoveText) st.leading = -Number(args[1]);
        tx = lx += Number(args[0]);
        ty = ly += Number(args[1]);
        break;
      case OPS.nextLine:
        tx = lx;
        ty = ly -= st.leading;
        break;
      case OPS.showText:
        if (!strokes) show((args[0] as (Glyph | number)[]) ?? []);
        break;
    }
  }
  endRun();

  function paint(op: number, subpaths: PdfSubpath[]): void {
    let stroke = STROKE.has(op);
    let fill = FILL.has(op) && !strokes;
    if ((!stroke && !fill) || !subpaths.length) return;
    const sa = st.strokeA * st.groupA;
    const fa = st.fillA * st.groupA;
    if (stroke && !(sa > 0)) stroke = false;
    if (fill && !(fa > 0)) fill = false;
    if (!stroke && !fill) return;
    if (off) {
      skipped.off++;
      return;
    }
    if ((fill && st.fillPattern) || (stroke && st.strokePattern && !strokes)) {
      const drawn = fill && st.fillPattern && paintTile(op, subpaths, fa);
      if ((!drawn || (stroke && st.strokePattern)) && seen(subpaths.flatMap((p) => boxOf(p)))) skipped.patterns++;
      fill &&= !st.fillPattern;
      stroke &&= !st.strokePattern;
      if (!stroke && !fill) return;
    }
    const k = scaleOf(st.m) || 1;
    const layer = layerName();
    shapes.push({
      stroke,
      fill,
      strokeRgb: st.stroke,
      fillRgb: st.fill,
      width: st.width * k,
      subpaths,
      evenOdd: EVEN_ODD.has(op),
      strokeAlpha: sa,
      fillAlpha: fa,
      dots: st.cap !== 0,
      ...(st.dash.some((d) => d > 0) ? { dash: st.dash.map((d) => d * k) } : {}),
      ...(layer ? { layer } : {}),
      clips: st.clips,
    });
  }

  /** 선만으로 된 타일로 칠한 자리: 되풀이한 선을 그 자리로 자른 모양으로 넣는다. 그릴 수 없으면 false */
  function paintTile(op: number, subpaths: PdfSubpath[], alpha: number): boolean {
    const tile = st.tile;
    if (!tile) return false;
    const area = new Region(subpaths.map((p) => flatten(chainOf({ ...p, closed: true }))).filter((l) => l.length >= 6), EVEN_ODD.has(op));
    const box = [area, ...st.clips].reduce((b, r) => [Math.max(b[0]!, r.minX), Math.max(b[1]!, r.minY), Math.min(b[2]!, r.maxX), Math.min(b[3]!, r.maxY)], [-Infinity, -Infinity, Infinity, Infinity]);
    const got = repeatTile(tile, box, tileBudget);
    if (!got) return false;
    tileBudget -= got.used;
    const k = scaleOf(tile.m as M) || 1;
    const layer = layerName();
    for (const r of got.runs)
      shapes.push({ stroke: true, fill: false, strokeRgb: r.rgb, fillRgb: 0, width: r.width * k, subpaths: r.subpaths, strokeAlpha: r.alpha * alpha, dots: r.cap !== 0, ...(layer ? { layer } : {}), clips: [...st.clips, area] });
    return true;
  }

  return { originX: 0, originY: 0, width: base.width, height: base.height, shapes, texts, skipped };
}

/** 선만으로 된 타일이 지닐 수 있는, 그림을 바꾸지 않는 연산 */
const TILE_PLAIN = new Set<number>([OPS.dependency, OPS.setLineJoin, OPS.setMiterLimit, OPS.setRenderingIntent, OPS.setFlatness, OPS.setFillRGBColor, OPS.beginMarkedContent, OPS.endMarkedContent, OPS.endPath]);

/** 무늬 타일(pdf.js의 setFillColorN 인자)이 곧은 실선만으로 되어 있으면 그 선들, 아니면 null(채움 · 곡선 · 점선 · 글 · 그림이 있거나 음영) */
function readTile(args: readonly unknown[], home: M): Tile | null {
  if (args[0] !== 'TilingPattern') return null;
  const [, color, ops, matrix, box, xstep, ystep, paintType] = args as [string, unknown, { fnArray: ArrayLike<number>; argsArray: ArrayLike<unknown> }, ArrayLike<number> | null, ArrayLike<number>, number, number, number];
  if (!ops?.fnArray || !box) return null;
  const bbox = [box[0]!, box[1]!, box[2]!, box[3]!] as const;
  const lines: TileLine[] = [];
  let st = { m: I, width: 1, cap: 0, rgb: 0, alpha: 1, dash: false };
  const stack: (typeof st)[] = [];
  // 색 없는 타일(PaintType 2)은 칠할 때 준 색으로 그린다
  const own = paintType === 2 ? hex(color) : null;
  let clip = false;
  for (let k = 0; k < ops.fnArray.length; k++) {
    const fn = ops.fnArray[k]!;
    const a = (ops.argsArray[k] ?? []) as unknown[];
    if (fn === OPS.save) stack.push({ ...st });
    else if (fn === OPS.restore) st = stack.pop() ?? st;
    else if (fn === OPS.transform) st.m = mul(st.m, a as unknown as M);
    else if (fn === OPS.setLineWidth) st.width = Number(a[0]) || 0;
    else if (fn === OPS.setLineCap) st.cap = Number(a[0]) || 0;
    else if (fn === OPS.setDash) st.dash = Array.from((a[0] as number[]) ?? []).some((d) => d > 0);
    else if (fn === OPS.setStrokeRGBColor) st.rgb = hex(a[0]);
    else if (fn === OPS.clip || fn === OPS.eoClip) clip = true;
    else if (fn === OPS.setGState) {
      for (const kv of (a[0] as [string, unknown][]) ?? []) {
        if (!Array.isArray(kv)) continue;
        const [name, v] = kv;
        if (name === 'LW') st.width = Number(v) || 0;
        else if (name === 'LC') st.cap = Number(v) || 0;
        else if (name === 'CA') st.alpha = Number(v);
        else if (name === 'D') st.dash = Array.from(((v as unknown[])?.[0] as number[]) ?? []).some((d) => d > 0);
        else if (name === 'SMask' && v) return null;
      }
    } else if (fn === OPS.constructPath) {
      const op = Number(a[0]);
      const raw = (a[1] as unknown[])?.[0];
      const subs = raw && typeof (raw as ArrayLike<number>).length === 'number' ? decodePath(raw as ArrayLike<number>, st.m) : [];
      if (clip) {
        // 자르기는 타일 상자를 통째로 품는 네모만(그 밖의 자르기는 옮기지 않는다)
        const r = new Region(subs.map((p) => flatten(chainOf({ ...p, closed: true }))), false);
        const e = 1e-6 * (bbox[2] - bbox[0] + bbox[3] - bbox[1]);
        if (!r.rect || r.minX > bbox[0] + e || r.minY > bbox[1] + e || r.maxX < bbox[2] - e || r.maxY < bbox[3] - e) return null;
      }
      clip = false;
      if (FILL.has(op)) return null;
      if (!STROKE.has(op)) continue;
      if (st.dash) return null;
      const w = st.width * Math.sqrt(Math.abs(st.m[0] * st.m[3] - st.m[1] * st.m[2]));
      for (const p of subs) {
        let x = p.x0;
        let y = p.y0;
        const to = (x1: number, y1: number) => {
          if (Math.hypot(x1 - x, y1 - y) > 0) lines.push({ x0: x, y0: y, x1, y1, rgb: own ?? st.rgb, width: w, alpha: st.alpha, cap: st.cap });
          x = x1;
          y = y1;
        };
        for (const g of p.segs) {
          if (g.k !== 'L') return null;
          to(g.x, g.y);
        }
        if (p.closed || op === OPS.closeStroke) to(p.x0, p.y0);
      }
    } else if (!TILE_PLAIN.has(fn)) return null;
  }
  return { m: mul(home, matrix && matrix.length === 6 ? (matrix as unknown as M) : I), bbox, xstep, ystep, lines };
}

/** 글을 채움 색으로 그리는지(방식 1은 선만) */
const textFill = (st: State) => (st.mode & 3) !== 1;

/** 부분 경로의 상자(네 구석) */
function boxOf(p: PdfSubpath): number[] {
  let x0 = p.x0;
  let y0 = p.y0;
  let x1 = p.x0;
  let y1 = p.y0;
  for (const g of p.segs) {
    x0 = Math.min(x0, g.x);
    y0 = Math.min(y0, g.y);
    x1 = Math.max(x1, g.x);
    y1 = Math.max(y1, g.y);
  }
  return [x0, y0, x1, y1];
}

/** 쪽이 모양을 직접 그리는 글꼴(Type 3)의 글자 높이: 글꼴 상자의 윗변까지 */
function type3Cap(f: FontInfo): number {
  const top = f.bbox?.[3] ?? 0;
  const k = Math.abs(f.fontMatrix?.[3] ?? 0.001);
  return top > 0 ? top * k : 0.7;
}

/** 쪽 수만 */
export async function pdfPageCount(data: Uint8Array): Promise<number> {
  const { pdf, close } = await openPdf(data);
  try {
    return pdf.numPages;
  } finally {
    await close();
  }
}
