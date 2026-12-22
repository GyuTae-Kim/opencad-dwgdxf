/** 객체 특성·측정값(특성 창, LIST, 치수 목록) */
import { codePointsOf } from '../core/arrays';
import type { CadColor, CadDocument, DimensionEntity, Entity, HatchEntity, HatchPath, Vec3 } from '../core/model';
import { hatchPathPieces } from '../edit/geom/bpoly';
import { pathLength, pathLength3, pathSignedArea } from '../edit/geom/curve';
import { isNaturalExt, ocsToWcs } from '../edit/geom/ocs';
import { curveLength3, entityPath } from '../edit/geom/path';
import { dimMeasurementOf } from '../edit/geom/dimmeasure';
import { tableKey } from '../core/model';
import { type UnitSettings, foldFullTurn, formatAngle, formatLength, rawAngle, rawLength } from '../core/units';
import { bulgeArc, ccwSweep, TAU } from '../geom/curves';
import { islandLoops, pathLoop } from '../render/hatch';
import { decodePercent } from '../text/mtext';
import { replaceStacks } from '../text/stack';
import { definitionName } from '../edit/dynblock';
import { lwVertices } from '../core/lwpoly';
import { polyDrawnBulgeVerts, polyVertices } from '../core/polyverts';
import { measureVars, rawDimVars } from '../edit/dim/vars';
import { dimKindName, showsMeasure, storedDimensionText } from '../edit/dim/format';
import { ctrlCount, fitCount, leaderCount } from '../core/flat3';
import { ft } from './filetext';

export const TYPE_NAMES: Record<string, string> = {
  LINE: '선',
  POINT: '점',
  CIRCLE: '원',
  ARC: '호',
  ELLIPSE: '타원',
  LWPOLYLINE: '폴리선',
  POLYLINE: '폴리선(2D/3D)',
  SPLINE: '스플라인',
  XLINE: '구성선',
  RAY: '광선',
  TEXT: '문자',
  ATTRIB: '속성',
  ATTDEF: '속성 정의',
  MTEXT: '여러 줄 문자',
  INSERT: '블록 참조',
  DIMENSION: '치수',
  LEADER: '지시선',
  MULTILEADER: '다중 지시선',
  HATCH: '해치',
  MPOLYGON: '다각형 해치',
  SOLID: '2D 솔리드',
  TRACE: '트레이스',
  '3DFACE': '3D 면',
  IMAGE: '래스터 이미지',
  WIPEOUT: '가리기',
  VIEWPORT: '뷰포트',
  MLINE: '여러 줄',
  TOLERANCE: '공차',
  SHAPE: '모양',
  ACAD_TABLE: '표',
  MESH: '메시',
  REGION: '영역',
  '3DSOLID': '3D 솔리드',
  BODY: '본체',
  OLE2FRAME: 'OLE 객체',
  OLEFRAME: 'OLE 객체',
  PDFUNDERLAY: 'PDF 언더레이',
  DWFUNDERLAY: 'DWF 언더레이',
  DGNUNDERLAY: 'DGN 언더레이',
  UNKNOWN: '사용자 객체',
};

export function typeName(e: Entity): string {
  if (e.type === 'UNKNOWN') return `${TYPE_NAMES.UNKNOWN} (${e.originalType})`;
  if (e.type === 'SPLINE' && e.helix) return '나선';
  if (e.type === 'DIMENSION') return `치수 (${dimTypeName(e)})`;
  return TYPE_NAMES[e.type] ?? e.type;
}

export function dimTypeName(d: DimensionEntity): string {
  if (d.subtype === 'ARC_DIMENSION') return '호 길이';
  if (d.subtype === 'LARGE_RADIAL_DIMENSION') return '꺾기';
  switch (d.dimType & 7) {
    case 0:
      return Math.abs(Math.sin(d.rotation)) < 1e-9 ? '선형(수평)' : Math.abs(Math.cos(d.rotation)) < 1e-9 ? '선형(수직)' : '선형(회전)';
    case 1:
      return '정렬';
    case 2:
      return '각도';
    case 3:
      return '지름';
    case 4:
      return '반지름';
    case 5:
      return '3점 각도';
    case 6:
      return d.dimType & 64 ? '세로좌표(X)' : '세로좌표(Y)';
    default:
      return '치수';
  }
}

export function colorText(c: CadColor): string {
  if (c.rgb !== undefined && c.aci !== 0 && !(c.aci === 256 && c.rgb === 0)) {
    const r = (c.rgb >> 16) & 255;
    const g = (c.rgb >> 8) & 255;
    const b = c.rgb & 255;
    return `${r},${g},${b}${c.name ? ` (${c.name})` : ''}`;
  }
  if (c.aci === 256) return 'ByLayer';
  if (c.aci === 0) return 'ByBlock';
  const names: Record<number, string> = { 1: '빨간색', 2: '노란색', 3: '초록색', 4: '하늘색', 5: '파란색', 6: '선홍색', 7: '흰색' };
  return names[c.aci] ?? `색상 ${c.aci}`;
}

export function lineweightText(lw: number): string {
  if (lw === -1) return 'ByLayer';
  if (lw === -2) return 'ByBlock';
  if (lw < 0) return '기본값';
  return `${(lw / 100).toFixed(2)} mm`;
}

export function transparencyText(t: number): string {
  if (t === -1) return 'ByLayer';
  if (t === -2) return 'ByBlock';
  return `${Math.round((1 - t / 255) * 100)}`;
}

// ---------------------------------------------------------------------------
// 길이·면적
// ---------------------------------------------------------------------------

export interface Bulged {
  x: number;
  y: number;
  bulge: number;
}

export function polyLength(vs: readonly Bulged[], closed: boolean): number {
  let L = 0;
  const n = vs.length;
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = vs[i]!;
    const b = vs[(i + 1) % n]!;
    const arc = bulgeArc(a.x, a.y, b.x, b.y, a.bulge);
    L += arc ? Math.abs(arc.sweep) * arc.r : Math.hypot(b.x - a.x, b.y - a.y);
  }
  return L;
}

/**
 * 볼록도를 포함한 닫힌 폴리선 면적(부호 있음). 첫 정점을 원점으로 옮겨 곱한다(736차 — 넓이는 옮겨도 같다. 절대 좌표를 그대로 곱하면
 * UTM 좌표(북 412만)의 12.34 × 5.67 사각형이 곱의 끝자리 오차로 69.9680(맞는 값 69.9678)이 되어 원점의 같은 사각형과 달랐다)
 */
export function polyArea(vs: readonly Bulged[]): number {
  const n = vs.length;
  const x0 = n ? vs[0]!.x : 0;
  const y0 = n ? vs[0]!.y : 0;
  let A = 0;
  for (let i = 0; i < n; i++) {
    const a = vs[i]!;
    const b = vs[(i + 1) % n]!;
    A += (a.x - x0) * (b.y - y0) - (b.x - x0) * (a.y - y0);
  }
  A /= 2;
  for (let i = 0; i < n; i++) {
    const a = vs[i]!;
    const b = vs[(i + 1) % n]!;
    const arc = bulgeArc(a.x, a.y, b.x, b.y, a.bulge);
    if (!arc) continue;
    const th = Math.abs(arc.sweep);
    const seg = (arc.r * arc.r * (th - Math.sin(th))) / 2;
    A += a.bulge > 0 ? seg : -seg;
  }
  return A;
}

/**
 * 특성 칸·LIST의 폴리선 면적: 열린 폴리선은 끝점과 시작점을 직선으로 이은 것으로 셈한다(748차 — AREA·면적 필드와 같다. Autodesk ActiveX Area 도움말
 * 「열린 객체는 시작점과 끝점을 직선으로 이은 것처럼 셈한다」. 마지막 정점의 볼록도는 그리지 않는 변이라 뺀다). 전에는 닫힌 폴리선만 면적 줄이 있었다
 */
function polyFaceArea(vs: readonly Bulged[], closed: boolean): number {
  return Math.abs(polyArea(closed ? vs : vs.map((v, i) => (i === vs.length - 1 ? { ...v, bulge: 0 } : v))));
}

/** 평탄 고리 [x0, y0, x1, y1, …]의 부호 있는 면적 — 첫 점을 원점으로 옮겨 곱한다(736차 — polyArea와 같은 까닭) */
export function ringArea(pts: readonly number[]): number {
  let A = 0;
  const x0 = pts[0] ?? 0;
  const y0 = pts[1] ?? 0;
  for (let i = 0, n = pts.length; i < n; i += 2) {
    const j = (i + 2) % n;
    A += (pts[i]! - x0) * (pts[j + 1]! - y0) - (pts[j]! - x0) * (pts[i + 1]! - y0);
  }
  return A / 2;
}

export function ringPerimeter(pts: readonly number[], closed = true): number {
  let L = 0;
  const n = pts.length;
  for (let i = 0; i + 3 < n; i += 2) L += Math.hypot(pts[i + 2]! - pts[i]!, pts[i + 3]! - pts[i + 1]!);
  if (closed && n >= 4) L += Math.hypot(pts[0]! - pts[n - 2]!, pts[1]! - pts[n - 1]!);
  return L;
}

/**
 * 해치 면적: 홀짝 규칙(바깥 고리 − 구멍). 고리가 서로 품는지는 꺾은선 고리로 가리고, 넓이는 경로의 곡선 그대로 잰다(747차 — 전에는 꺾은선 고리의 넓이라
 * 원 구멍이 든 해치가 AREA로 잰 경계와 넷째 자리에서 달랐고, 펴는 정도가 무늬 축척을 따라 같은 경계의 넓이가 축척마다 달랐다: 축척 50에서 8743.3629가 8745.3806).
 * 곡선 넓이가 꺾은선 넓이와 펴는 오차보다 크게 다르면(끊긴 모서리·규격 밖 모서리) 화면이 채우는 꺾은선 넓이를 쓴다.
 * 고리가 서로 걸치면(겹친 두 객체를 골라 만든 해치) 칠하는 곳을 직접 잰다(752차 — 겹침이 400인 1,200 두 네모가 2,400이었다. 무늬가 그리는 곳은 1,600)
 */
export function hatchArea(h: HatchEntity): number {
  const tol = 1e-6 + 0.0005 * Math.max(1, Math.abs(h.patternScale));
  const pathOf = new Map<number[], HatchPath>();
  for (const p of h.paths) {
    const l = pathLoop(p, tol);
    if (l.length >= 6) pathOf.set(l, p);
  }
  const loops = islandLoops([...pathOf.keys()], h.hatchStyle);
  // 깊이 = 다른 고리 안에 든 횟수
  let total = 0;
  let nested = 0;
  for (let i = 0; i < loops.length; i++) {
    const l = loops[i]!;
    const x = (l[0]! + l[2]!) / 2;
    const y = (l[1]! + l[3]!) / 2;
    let depth = 0;
    for (let j = 0; j < loops.length; j++) if (j !== i && inside(x, y, loops[j]!)) depth++;
    const flat = Math.abs(ringArea(l));
    const exact = Math.abs(pathSignedArea({ pieces: hatchPathPieces(pathOf.get(l)!), closed: true, z: 0 }));
    const a = Math.abs(exact - flat) <= tol * ringPerimeter(l) + 1e-3 * flat ? exact : flat;
    total += depth % 2 === 0 ? a : -a;
    nested += depth % 2 === 0 ? flat : -flat;
  }
  if (pathOf.size > 1) {
    // 서로 걸친 고리는 품은 횟수로 더하고 뺄 수 없다: 점을 품은 고리 수로 칠하는 곳을 정해 가로 띠로 잰다(752차)
    const all = [...pathOf.keys()];
    const scan = coveredArea(all, h.hatchStyle);
    if (Math.abs(scan - Math.abs(nested)) > 1e-6 * all.reduce((n, l) => n + Math.abs(ringArea(l)), 0)) {
      const span = all.reduce((n, l) => Math.max(n, ringPerimeter(l)), 0);
      // 호를 편 꺾은선의 넓이는 모자란 만큼이 펴는 정도에 비례한다(호 하나를 1,024로 나눠도 넷째 자리에서 다르다): 두 정도로 재서 그만큼을 더한다
      const at = (t: number) => coveredArea([...pathOf.values()].map((p) => pathLoop(p, t)), h.hatchStyle);
      const fine = at(span * 1e-6);
      return fine + (fine - at(span * 4e-6)) / 3;
    }
  }
  return Math.abs(total);
}

/**
 * 고리들이 칠하는 넓이. 점을 품은 고리 수 c로 정한다(섬 감지 스타일 — `render/hatch.ts islandLoops`와 같은 뜻): 일반은 홀수, 외부는 하나, 무시는 하나 이상.
 * 정점의 y마다 가로 띠로 나누고, 띠 안에서 변이 엇갈리면 그 높이에서 다시 나눈다. 띠 안의 칸은 사다리꼴이라 가운데 폭 × 높이가 정확한 넓이다
 */
function coveredArea(loops: readonly number[][], style: number): number {
  const filled = style === 1 ? (c: number) => c === 1 : style === 2 ? (c: number) => c > 0 : (c: number) => c % 2 === 1;
  const ox = loops[0]?.[0] ?? 0;
  const oy = loops[0]?.[1] ?? 0;
  interface Edge {
    y0: number;
    y1: number;
    x0: number;
    k: number;
    loop: number;
  }
  const edges: Edge[] = [];
  const ys: number[] = [];
  loops.forEach((l, loop) => {
    for (let i = 0, n = l.length; i < n; i += 2) {
      const j = (i + 2) % n;
      let [xa, ya, xb, yb] = [l[i]! - ox, l[i + 1]! - oy, l[j]! - ox, l[j + 1]! - oy];
      ys.push(ya);
      if (ya === yb) continue;
      if (ya > yb) [xa, ya, xb, yb] = [xb, yb, xa, ya];
      edges.push({ y0: ya, y1: yb, x0: xa, k: (xb - xa) / (yb - ya), loop });
    }
  });
  edges.sort((a, b) => a.y0 - b.y0);
  ys.sort((a, b) => a - b);
  const xAt = (e: Edge, y: number) => e.x0 + (y - e.y0) * e.k;
  const inLoop = new Uint8Array(loops.length);
  let area = 0;
  let next = 0;
  let active: Edge[] = [];
  const strip = (a: number, b: number) => {
    const m = (a + b) / 2;
    const row = active.map((e) => ({ x: xAt(e, m), loop: e.loop })).sort((p, q) => p.x - q.x);
    inLoop.fill(0);
    let c = 0;
    let w = 0;
    row.forEach((e, i) => {
      if (i && filled(c)) w += e.x - row[i - 1]!.x;
      inLoop[e.loop]! ^= 1;
      c += inLoop[e.loop] ? 1 : -1;
    });
    area += w * (b - a);
  };
  for (let i = 0; i + 1 < ys.length; i++) {
    const a = ys[i]!;
    const b = ys[i + 1]!;
    if (!(b > a)) continue;
    while (next < edges.length && edges[next]!.y0 <= a) active.push(edges[next++]!);
    active = active.filter((e) => e.y1 > a);
    if (active.length < 2) continue;
    // 띠 안에서 엇갈리는 높이: 아래에서 놓인 차례와 위에서 놓인 차례가 다른 짝
    const cuts: number[] = [];
    active.sort((p, q) => xAt(p, a) - xAt(q, a) || p.k - q.k);
    // 위에서 놓인 차례로 하나씩 끼워 넣으며 앞지른 짝을 모두 본다
    for (let u = 1; u < active.length; u++) {
      const q = active[u]!;
      let v = u - 1;
      for (; v >= 0 && xAt(active[v]!, b) > xAt(q, b); v--) {
        const p = active[v]!;
        const y = a + (xAt(q, a) - xAt(p, a)) / (p.k - q.k);
        if (y > a && y < b) cuts.push(y);
        active[v + 1] = p;
      }
      active[v + 1] = q;
    }
    let from = a;
    for (const y of cuts.sort((p, q) => p - q)) {
      if (y > from) strip(from, y);
      from = Math.max(from, y);
    }
    strip(from, b);
  }
  return area;
}

function inside(x: number, y: number, c: readonly number[]): boolean {
  let r = false;
  for (let i = 0, n = c.length, j = n - 2; i < n; j = i, i += 2) {
    const xi = c[i]!;
    const yi = c[i + 1]!;
    const xj = c[j]!;
    const yj = c[j + 1]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) r = !r;
  }
  return r;
}

// ---------------------------------------------------------------------------
// 치수
// ---------------------------------------------------------------------------

export function dimVars(doc: CadDocument, d: { dimStyle: string; overrides?: Record<number, string | number>; xdata?: DimensionEntity['xdata']; dimType?: number; subtype?: string }): Record<string, number | string> {
  // 그 종류의 하위 스타일(이름$2 등)이 있으면 그것. 675차: 채우기는 편집 커널·그리기와 같은 한 곳(`filledDimVars` — 스타일의 빈 칸은
  // 처음 값, 머리말 $DIM…은 스타일이 없을 때만). 전에는 스타일 앞에 머리말을 깔아 분해한 공차 글 높이가 DWG 저장 뒤 그림과 달라졌다.
  // 676차: 스타일 고르기도 그리기·편집 커널과 같은 한 곳(`dimStyleOf` — 빈 이름·표에 없는 이름이면 STANDARD). 전에는 머리말로 물러나
  // 표에 없는 스타일 이름 치수의 표시 숫자가 머리말 $DIMDEC 자릿수였다(블록·그림은 STANDARD 자릿수). 676차 ⓑ: 채운 값에 R14 이전 스타일의
  // 옛 변수(DIMUNIT·DIMFIT)·스타일 확장 자료(DIMLTYPE 등)까지 편집 커널과 같은 한 곳(`dimStyleVars`) — 전에는 R14 스타일 숫자가 십진이었다.
  // 677차: 객체 재지정 풀기(핸들 코드 340~347 → 이름·옛 DIMUNIT 재지정 270 → DIMLUNIT·DIMFRAC·객체 확장 자료 DIMLTYPE 등)도 편집 커널
  // 한 곳(`rawDimVars`) — 전에는 날 값만 덮어 옛 DIMUNIT 재지정 치수의 조회 숫자가 십진(블록은 건축 단위), DIMTXSTY·DIMLTYPE이 핸들·빈 값이었다
  return rawDimVars(doc, d);
}

/**
 * 그리기(`render/build.ts` `dimVars` — Builder 안이라 여기서 부를 수 없음)와 같은 스타일 차례로 고른 치수 변수: 그 종류의 하위 스타일 ??
 * 그 이름 ?? STANDARD. 581차가 옛 지시선 분해 자리에 넣은 차례를 585차가 공차 분해·대칭과 함께 쓰려고 묶음. 676차: 그 차례가
 * `dimVars`의 스타일 고르기 한 곳(`dimStyleOf`)이 되어 같은 셈 — 부르는 자리(분해·문자 바꾸기)를 그대로 두려고 이름만 남김
 */
export function drawnDimVars(doc: CadDocument, d: { dimStyle: string; overrides?: Record<number, string | number>; dimType?: number; subtype?: string }): Record<string, number | string> {
  return dimVars(doc, d);
}

/**
 * 치수 측정값(파일 42가 없으면 정의점으로 계산 — edit/geom/dimmeasure.ts). 각도는 라디안.
 * 136차: 각도·세로좌표·호 길이도 잰다(전에는 선형·정렬·반지름·지름만 — R13·R14 DXF의 각도 치수는 NaN이었다).
 * 길이 치수의 값은 AutoCAD 42처럼 DIMLFAC 몫을 곱한 값이다(145차 — doc이 있으면 잰 값에도 곱한다)
 */
export function dimMeasurement(d: DimensionEntity, doc?: CadDocument): number {
  return dimMeasurementOf(d, doc);
}

/** 각도 치수(두 선·세 점 — 호 길이 치수는 길이): 측정값이 라디안 */
export const isAngleDim = (d: DimensionEntity): boolean => d.subtype !== 'ARC_DIMENSION' && ((d.dimType & 7) === 2 || (d.dimType & 7) === 5);

/**
 * 치수 측정값 글: 각도는 도, 길이는 소수 넷째 자리(표시 문자 줄은 치수 유형 꼴 — DIMDEC 등). LIST·DBLIST·휴대폰 정보 카드·특성 팔레트·빠른 특성·치수 목록이
 * 이 함수 하나(417차 — 특성 팔레트·빠른 특성은 숫자 칸 꼴이라 각도 치수를 라디안 「0.581776」, 길이를 「12.34549」로 보여 LIST 「33.3333°」·「12.3455」와 달랐다)
 */
export const measurementText = (value: number, isAngle: boolean): string => (isAngle ? formatAngle(value, { aunits: 0, auprec: 4 }) : formatLength(value, { lunits: 2, luprec: 4 }));

/** 치수 문자 MTEXT의 평문: 숫자 바로 뒤 쌓은 분수 앞에 빈칸을 둔다(`10{\H1x;\S1#2;}"` → `10 1/2"` — plainText만으로는 `101/2"`) */
export function dimPlainText(s: string): string {
  return plainText(s.replace(/(\d)((?:\{\\H[^;\\]*;)?\\S)/g, '$1 $2'));
}

/** 치수 블록이 그리는 문자: 블록에 MTEXT가 하나뿐이면 그 평문, 아니면(블록이 없거나 R12 TEXT·여러 MTEXT) null */
function drawnDimText(doc: CadDocument, d: DimensionEntity): string | null {
  const b = d.block ? doc.blocks.get(tableKey(d.block)) : undefined;
  if (!b) return null;
  let t: string | null = null;
  for (const e of b.entities)
    if (e.type === 'MTEXT') {
      if (t !== null) return null;
      t = e.text;
    }
  return t === null ? null : dimPlainText(t);
}

function zeroSuppress(s: string, dimzin: number): string {
  let out = s;
  if (dimzin & 8 && out.includes('.')) out = out.replace(/0+$/, '').replace(/\.$/, '');
  if (dimzin & 4) out = out.replace(/^(-?)0\./, '$1.');
  return out;
}

/**
 * 치수 표시 문자(서식 코드 제외).
 * - text(특성 "표시 문자"·정보 카드·치수 목록): 측정값을 보이는 치수(사용자 문자 없음·`<>`)는 블록이 그리는 문자 — 블록에 MTEXT가 하나면 그 문자(이 앱이 화면에
 *   그리는 것이 그 블록이다), 없으면 치수 생성기가 블록에 쓰는 셈(edit/dim/format.ts storedDimensionText — DIMZIN 0 생략·도분초·공차·대체 단위). 146차: 전에는 아래 formatted로
 *   만들어 블록 문자와 꼴이 달랐다(블록 `4'`·`11"`·`10°` ↔ 표시 `4'-0"`·`0'-11"`·`10d`). 측정값을 보이지 않는 사용자 문자는 그대로.
 * - formatted: 측정값의 숫자 문자(도면 단위 표시 꼴) — 치수 목록의 재지정 값 판정과 편집 커널의 블록 숫자 바꾸기(edit/geom/xannot updateDimNumber)가 숫자를 읽는다
 */
export function dimDisplayText(doc: CadDocument, d: DimensionEntity): { text: string; value: number; formatted: string; isAngle: boolean } {
  const v = dimVars(doc, d);
  const k = d.dimType & 7;
  const isAngle = isAngleDim(d);
  const m = dimMeasurement(d, doc);
  let formatted: string;
  // 숫자 문자는 치수 글(도면 내용) 쪽이라 부호·꼴 그대로(rawAngle·rawLength — 417차 화면 글 고침 밖)
  if (isAngle) {
    const prec = Number(v.DIMADEC ?? 0) >= 0 ? Number(v.DIMADEC) : Number(v.DIMDEC ?? 0);
    formatted = rawAngle(m, { aunits: Number(v.DIMAUNIT ?? 0) === 1 ? 1 : Number(v.DIMAUNIT ?? 0), auprec: prec });
    formatted = zeroSuppress(formatted.replace('°', ''), Number(v.DIMAZIN ?? 0)) + (Number(v.DIMAUNIT ?? 0) === 0 ? '°' : '');
  } else {
    // 측정값(42)에는 DIMLFAC 몫이 이미 들어 있다(145차 — AutoCAD가 그렇게 적고, 파일에 없으면 dimMeasurementOf가 곱한다).
    // 전에는 여기서 또 곱해 DIMLFAC가 1이 아닌 AutoCAD 치수가 블록 문자와 다른 값을 보였다(4' → 3'-6")
    let val = m;
    const rnd = Number(v.DIMRND ?? 0);
    if (rnd > 0) val = Math.round(val / rnd) * rnd;
    const lunit = Number(v.DIMLUNIT ?? 2);
    formatted = rawLength(val, { lunits: lunit === 6 ? 2 : lunit, luprec: Number(v.DIMDEC ?? 4) });
    if (lunit === 2 || lunit === 6) formatted = zeroSuppress(formatted, Number(v.DIMZIN ?? 0));
    const dsep = Number(v.DIMDSEP ?? 46);
    if (dsep && dsep !== 46) formatted = formatted.replace('.', String.fromCharCode(dsep));
    const post = String(v.DIMPOST ?? '');
    if (post && post !== '.') formatted = post.includes('<>') ? post.replace('<>', formatted) : formatted + post;
    if (k === 3) formatted = '%%c' + formatted;
    if (k === 4) formatted = 'R' + formatted;
  }
  const user = d.text ?? '';
  let text: string;
  if (!showsMeasure(user)) text = user === ' ' ? '' : plainText(user);
  else {
    const drawn = drawnDimText(doc, d);
    if (drawn !== null) text = drawn;
    else if (Number.isFinite(m)) text = dimPlainText(storedDimensionText(measureVars(doc, d), dimKindName(d), m, user).mtext);
    else text = plainText(user ? user.replace('<>', formatted) : formatted);
  }
  return { text, value: m, formatted: plainText(formatted), isAngle };
}

/** MTEXT 서식을 지운 글자 */
export function plainText(s: string): string {
  let t = replaceStacks(s, (top, bot, sep) => (sep ? `${top}/${bot}` : top))
    .replace(/\\P/g, '\n')
    .replace(/\\[Xx]/g, '\n')
    .replace(/\\[ACFHQTWfcp][^;]*;/g, '')
    .replace(/\\[LlOoKk~]/g, '')
    .replace(/\\([\\{}])/g, '$1')
    .replace(/[{}]/g, '');
  // 문자 내용 길이를 따른다(조각으로 나눠 푼다 — 110차)
  t = codePointsOf(decodePercent(t).filter((c) => c >= 0));
  return t;
}

// ---------------------------------------------------------------------------
// 특성 목록
// ---------------------------------------------------------------------------

export interface PropRow {
  k: string;
  v: string;
  /** 값이 도면에서 온 글(도면층·스타일·블록 이름, 문자 내용, 경로 등) — 화면 번역층이 옮기지 않는다(104차) */
  file?: boolean;
}

/** 도면 글 값 줄 */
const fileRow = (k: string, v: string): PropRow => ({ k, v, file: true });
export interface PropGroup {
  title: string;
  rows: PropRow[];
}

/**
 * LIST가 위치를 보이는 좌표계(AutoCAD 도움말 LIST: 위치를 현재 UCS 기준 X·Y·Z로, 돌출 방향은 현재 UCS의 Z축과 다를 때 UCS 좌표로).
 * point·dir은 WCS를 받는다. 특성 팔레트·DBLIST·휴대폰 정보 카드는 frame 없이 WCS 좌표 그대로다(747차 — 전에는 저장된 OCS 값)
 */
export interface ListFrame {
  point(p: Vec3): Vec3;
  dir(v: Vec3): Vec3;
}

/** 단위 벡터 성분(돌출 방향): 길이 단위가 아니라 소수 넷째 자리 */
const unitText = (v: number) => (Math.abs(v) < 5e-5 ? 0 : v).toFixed(4);

/** 좌표계를 돌린 계산 끝자리(cos 90° ≈ 6e-17 등)로 0이 "-0.0000"으로 보이지 않게(보이는 자릿수보다 훨씬 작은 값만 0) */
export const zeroish = (v: number) => (Math.abs(v) < 1e-9 ? 0 : v);

export function entityProperties(doc: CadDocument, e: Entity, u: UnitSettings, frame?: ListFrame): PropGroup[] {
  const L = (v: number) => formatLength(v, u);
  // A는 방향 각(선 각도·호 시작/끝·방향·회전·기울기·해치 각) — 한 바퀴로 반올림되면 0 방향 글(507차). 크기인 각(호 사이 각도·타원 매개변수)은 formatAngle 그대로
  const A = (v: number) => formatAngle(foldFullTurn(v, u), u);
  // LIST(frame)는 늘 X, Y, Z. ocs: 객체 좌표계(OCS)로 저장된 점(원·호 중심, 문자·블록 삽입점, 폴리선 정점, 치수 문자 중간점)
  const P = (p: { x: number; y: number; z?: number }, ocs = false) => {
    const p3 = { x: p.x, y: p.y, z: p.z ?? 0 };
    const w = ocs && !isNaturalExt(e.extrusion) ? ocsToWcs(p3, e.extrusion) : p3;
    // 747차: 돌출 방향이 −Z인 객체(뒤집힌 원·블록 참조)도 화면 자리의 값 — 전에는 저장된 OCS 값이라 LIST·상태 막대와 X 부호가 반대였다
    if (!frame) return `${L(w === p3 ? w.x : zeroish(w.x))}, ${L(w === p3 ? w.y : zeroish(w.y))}${zeroish(w.z) ? `, ${L(w.z)}` : ''}`;
    const q = frame.point(w);
    return `${L(zeroish(q.x))}, ${L(zeroish(q.y))}, ${L(zeroish(q.z))}`;
  };
  const area = (v: number) => formatLength(v, { lunits: u.lunits === 3 || u.lunits === 4 ? 2 : u.lunits, luprec: u.luprec });
  const general: PropRow[] = [
    { k: '종류', v: typeName(e) },
    fileRow('도면층', e.layer),
    { k: '색상', v: colorText(e.color) },
    fileRow('선종류', e.linetype),
    { k: '선종류 축척', v: String(+e.ltscale.toFixed(4)) },
    { k: '선가중치', v: lineweightText(e.lineweight) },
    { k: '투명도', v: transparencyText(e.transparency) },
    { k: '핸들', v: e.handle },
  ];
  if (e.thickness) general.push({ k: '두께', v: L(e.thickness) });
  if (e.hyperlink) general.push(fileRow('하이퍼링크', e.hyperlink.url));
  const geo: PropRow[] = [];
  const misc: PropRow[] = [];
  switch (e.type) {
    case 'LINE': {
      const dx = e.end.x - e.start.x;
      const dy = e.end.y - e.start.y;
      geo.push(
        { k: '시작점', v: P(e.start) },
        { k: '끝점', v: P(e.end) },
        { k: '델타 X', v: L(dx) },
        { k: '델타 Y', v: L(dy) },
        // 높이가 다른 선만(749차 — 길이는 Z까지 잰 값이라 델타 X·Y만으로는 맞지 않아 보였다)
        ...(zeroish(e.end.z - e.start.z) ? [{ k: '델타 Z', v: L(e.end.z - e.start.z) }] : []),
        { k: '길이', v: L(Math.hypot(dx, dy, e.end.z - e.start.z)) },
        { k: '각도', v: A(Math.atan2(dy, dx) < 0 ? Math.atan2(dy, dx) + TAU : Math.atan2(dy, dx)) },
      );
      break;
    }
    case 'CIRCLE':
      geo.push(
        { k: '중심', v: P(e.center, true) },
        { k: '반지름', v: L(e.radius) },
        { k: '지름', v: L(e.radius * 2) },
        { k: '둘레', v: L(e.radius * TAU) },
        { k: '면적', v: area(Math.PI * e.radius * e.radius) },
      );
      break;
    case 'ARC': {
      const sw = ccwSweep(e.startAngle, e.endAngle);
      geo.push(
        { k: '중심', v: P(e.center, true) },
        { k: '반지름', v: L(e.radius) },
        // 돌출 방향이 −Z여도 저장 값(객체 좌표계의 각) 그대로(748차 결정 — ObjectARX 개발자 안내서 「Entity Coordinate System」: 호의 중심은
        // WCS로 돌려주지만 시작·끝 각도는 그 객체의 ECS로만 뜻이 있다). 목록의 돌출 방향 줄이 함께 보인다
        { k: '시작 각도', v: A(e.startAngle) },
        { k: '끝 각도', v: A(e.endAngle) },
        { k: '사이 각도', v: formatAngle(sw, u) },
        { k: '호 길이', v: L(e.radius * sw) },
        { k: '현 길이', v: L(2 * e.radius * Math.sin(sw / 2)) },
        { k: '면적', v: area((e.radius * e.radius * (sw - Math.sin(sw))) / 2) },
      );
      break;
    }
    case 'ELLIPSE': {
      const a = Math.hypot(e.majorAxis.x, e.majorAxis.y, e.majorAxis.z);
      const b = a * e.ratio;
      const full = Math.abs(e.endParam - e.startParam - TAU) < 1e-9 || Math.abs(e.endParam - e.startParam) < 1e-12;
      geo.push({ k: '중심', v: P(e.center) }, { k: '장축 반지름', v: L(a) }, { k: '단축 반지름', v: L(b) }, { k: '반지름 비율', v: e.ratio.toFixed(4) });
      if (full) geo.push({ k: '둘레', v: L(curveLength3(e)) }, { k: '면적', v: area(Math.PI * a * b) });
      else {
        // 747차: 타원호도 호처럼 길이와 (현으로 닫은) 면적을 보인다 — AREA와 같은 값, 전에는 어느 칸에도 길이가 없었다
        const sw = ccwSweep(e.startParam, e.endParam);
        geo.push({ k: '시작 매개변수', v: formatAngle(e.startParam, u) }, { k: '끝 매개변수', v: formatAngle(e.endParam, u) }, { k: '길이', v: L(curveLength3(e)) }, { k: '면적', v: area((a * b * (sw - Math.sin(sw))) / 2) });
      }
      break;
    }
    case 'LWPOLYLINE': {
      const vs = lwVertices(e);
      geo.push({ k: '정점 수', v: String(vs.length) }, { k: '닫힘', v: e.closed ? '예' : '아니요' }, { k: '길이', v: L(polyLength(vs, e.closed)) });
      geo.push({ k: '면적', v: area(polyFaceArea(vs, e.closed)) });
      if (e.constantWidth) geo.push({ k: '전역 폭', v: L(e.constantWidth) });
      if (e.elevation) geo.push({ k: '고도', v: L(e.elevation) });
      const v0 = vs[0];
      if (v0) geo.push({ k: '첫 정점', v: frame || !isNaturalExt(e.extrusion) ? P({ x: v0.x, y: v0.y, z: e.elevation ?? 0 }, true) : P(v0) });
      break;
    }
    case 'POLYLINE': {
      const vs = polyVertices(e).filter((v) => !(v.flags & 16) && !(v.faceIndices && !(v.flags & 64)));
      const closed = (e.flags & 1) !== 0;
      geo.push({ k: '종류', v: { '2d': '2D 폴리선', '3d': '3D 폴리선', mesh: '폴리곤 메시', polyface: '폴리페이스 메시' }[e.kind] });
      geo.push({ k: '정점 수', v: String(vs.length) });
      if (e.kind === '2d') {
        const b = vs.map((v) => ({ x: v.location.x, y: v.location.y, bulge: v.bulge }));
        geo.push({ k: '닫힘', v: closed ? '예' : '아니요' }, { k: '길이', v: L(polyLength(b, closed)) });
        geo.push({ k: '면적', v: area(polyFaceArea(b, closed)) });
      } else if (e.kind === '3d') {
        // 747차: 닫힌 3D 폴리선은 끝점에서 시작점으로 닫는 변까지 잰다(2D 폴리선과 같이 「닫힘」도 보인다)
        geo.push({ k: '닫힘', v: closed ? '예' : '아니요' }, { k: '길이', v: L(curveLength3(e)) });
      }
      break;
    }
    case 'SPLINE':
      geo.push(
        { k: '차수', v: String(e.degree) },
        { k: '조정점 수', v: String(ctrlCount(e)) },
        { k: '맞춤점 수', v: String(fitCount(e)) },
        { k: '닫힘', v: e.flags & 1 ? '예' : '아니요' },
        { k: '길이', v: L(curveLength3(e)) },
      );
      {
        // 748차: 닫힌 평면 스플라인도 면적(AREA와 같다. Z가 바뀌는 스플라인은 두 길이가 다르다)
        const p = entityPath(e);
        if (p?.closed && pathLength(p) === pathLength3(p)) geo.push({ k: '면적', v: area(Math.abs(pathSignedArea(p))) });
      }
      break;
    case 'POINT':
      geo.push({ k: '위치', v: P(e.position) });
      break;
    case 'XLINE':
    case 'RAY':
      geo.push({ k: '기준점', v: P(e.base) }, { k: '방향', v: A(Math.atan2(e.direction.y, e.direction.x)) });
      break;
    case 'TEXT':
    case 'ATTRIB':
    case 'ATTDEF': {
      if ('tag' in e) misc.push(fileRow('태그', e.tag));
      misc.push(
        fileRow('내용', plainText(e.text)),
        fileRow('문자 스타일', e.style),
        { k: '높이', v: L(e.height) },
        { k: '회전', v: A(e.rotation) },
        { k: '폭 비율', v: e.widthFactor.toFixed(4) },
        { k: '기울기', v: A(e.oblique) },
        { k: '자리맞추기', v: justify(e.halign, e.valign) },
      );
      geo.push({ k: '위치', v: P(e.insert, true) });
      break;
    }
    case 'MTEXT': {
      const st = doc.textStyles.get(tableKey(e.style));
      misc.push(
        fileRow('내용', plainText(e.text)),
        fileRow('문자 스타일', e.style),
        { k: '문자 높이', v: L(e.height) },
        { k: '폭', v: e.width ? L(e.width) : '줄바꿈 없음' },
        { k: '부착', v: ['', '위 왼쪽', '위 중심', '위 오른쪽', '중간 왼쪽', '중간 중심', '중간 오른쪽', '아래 왼쪽', '아래 중심', '아래 오른쪽'][e.attachment] ?? String(e.attachment) },
        { k: '줄 간격 비율', v: e.lineSpacingFactor.toFixed(2) },
      );
      if (st) misc.push(fileRow('글꼴', st.fontFamily || st.font || '-'));
      geo.push({ k: '위치', v: P(e.insert) });
      break;
    }
    case 'INSERT': {
      // 동적 블록 표현(*U…)은 정의 이름을 보이고 표현 블록 이름은 따로 둔다
      let dyn: string | null = null;
      if (/^\*U/i.test(e.block)) {
        try {
          dyn = definitionName(doc, e);
        } catch {
          dyn = null;
        }
      }
      misc.push(fileRow('이름', dyn ?? e.block));
      if (dyn) misc.push(fileRow('표현 블록', e.block));
      geo.push(
        { k: '위치', v: P(e.insert, true) },
        { k: '축척 X', v: e.scale.x.toFixed(4) },
        { k: '축척 Y', v: e.scale.y.toFixed(4) },
        { k: '축척 Z', v: e.scale.z.toFixed(4) },
        { k: '회전', v: A(e.rotation) },
      );
      if (e.columnCount > 1 || e.rowCount > 1) geo.push({ k: '열 × 행', v: `${e.columnCount} × ${e.rowCount}` }, { k: '열 간격', v: L(e.columnSpacing) }, { k: '행 간격', v: L(e.rowSpacing) });
      // 이름표의 태그도 도면 글(ft — "속성 {0}" 틀의 자리로만 옮긴다)
      for (const a of e.attribs) misc.push(fileRow(`속성 ${ft(a.tag)}`, plainText(a.text)));
      const b = doc.blocks.get(tableKey(e.block));
      if (b?.description) misc.push(fileRow('블록 설명', b.description));
      break;
    }
    case 'DIMENSION': {
      const t = dimDisplayText(doc, e);
      misc.push(
        { k: '치수 종류', v: dimTypeName(e) },
        { k: '측정값', v: measurementText(t.value, t.isAngle) },
        fileRow('표시 문자', t.text),
        e.text ? fileRow('문자 재지정', plainText(e.text)) : { k: '문자 재지정', v: '없음' },
        fileRow('치수 스타일', e.dimStyle),
      );
      geo.push({ k: '문자 위치', v: P(e.textMid, true) });
      break;
    }
    case 'HATCH':
    case 'MPOLYGON': {
      misc.push(fileRow('무늬', e.solid ? 'SOLID' : e.patternName || '-'));
      if (!e.solid) misc.push({ k: '축척', v: e.patternScale.toFixed(4) }, { k: '각도', v: A(e.patternAngle) });
      if (e.gradient) misc.push(fileRow('그라데이션', e.gradient.name));
      misc.push({ k: '연관', v: e.associative ? '예' : '아니요' }, { k: '경계 수', v: String(e.paths.length) });
      geo.push({ k: '면적', v: area(hatchArea(e)) });
      break;
    }
    case 'VIEWPORT': {
      const k = e.viewHeight > 0 ? e.height / e.viewHeight : 0;
      geo.push({ k: '중심', v: P(e.center) }, { k: '폭', v: L(e.width) }, { k: '높이', v: L(e.height) }, { k: '표준 축척', v: k ? scaleText(k) : '-' });
      break;
    }
    case 'MULTILEADER':
      if (e.context.text) misc.push(fileRow('내용', plainText(e.context.text.text)));
      misc.push({ k: '지시선 수', v: String(e.context.leaders.length) });
      break;
    case 'LEADER':
      geo.push({ k: '정점 수', v: String(leaderCount(e)) });
      break;
    case 'ACAD_TABLE':
      misc.push({ k: '행 × 열', v: `${e.rows} × ${e.columns}` });
      geo.push({ k: '위치', v: P(e.insert) });
      break;
    case 'IMAGE':
    case 'WIPEOUT': {
      const w = Math.hypot(e.uVector.x, e.uVector.y) * e.imageSize.x;
      const h = Math.hypot(e.vVector.x, e.vVector.y) * e.imageSize.y;
      geo.push({ k: '위치', v: P(e.insert) }, { k: '폭', v: L(w) }, { k: '높이', v: L(h) });
      if (e.imageDef) {
        const def = doc.objects.get(e.imageDef) as { fileName?: string } | undefined;
        if (def?.fileName) misc.push(fileRow('파일', def.fileName));
      }
      break;
    }
    default:
      break;
  }
  // LIST: 돌출 방향이 현재 UCS의 Z축(0, 0, 1)과 다르면 UCS 좌표로(이 앱의 UCS Z축은 WCS Z와 같다)
  if (frame && e.extrusion && !isNaturalExt(e.extrusion)) {
    const n = e.extrusion;
    const l = Math.hypot(n.x, n.y, n.z) || 1;
    const d = frame.dir({ x: n.x / l, y: n.y / l, z: n.z / l });
    geo.push({ k: '돌출 방향', v: `${unitText(d.x)}, ${unitText(d.y)}, ${unitText(d.z)}` });
  }
  const groups: PropGroup[] = [{ title: '일반', rows: general }];
  if (geo.length) groups.push({ title: '형상', rows: geo });
  if (misc.length) groups.push({ title: e.type === 'INSERT' ? '기타·속성' : '문자·기타', rows: misc });
  return groups;
}

function justify(h: number, v: number): string {
  if (h === 3) return '정렬';
  if (h === 5) return '맞춤';
  if (h === 4) return '중간';
  const hv = ['왼쪽', '중심', '오른쪽'][h] ?? '왼쪽';
  const vv = ['기준선', '아래', '중간', '맨 위'][v] ?? '기준선';
  if (v === 0) return h === 0 ? '왼쪽' : hv;
  return `${vv} ${hv}`;
}

export function scaleText(k: number): string {
  if (k >= 1) {
    const r = Math.round(k * 1000) / 1000;
    return `${r}:1`;
  }
  const inv = 1 / k;
  const r = Math.abs(inv - Math.round(inv)) < 1e-6 * inv ? Math.round(inv) : Math.round(inv * 1000) / 1000;
  return `1:${r}`;
}

/** 여러 객체 길이 합(LIST·선택 정보) */
export function entityLength(e: Entity): number | null {
  switch (e.type) {
    case 'LINE':
      return Math.hypot(e.end.x - e.start.x, e.end.y - e.start.y, e.end.z - e.start.z);
    // 반지름 0·음수 원·호는 그리지 않는다(522차) — 길이 합에 음수 둘레를 더하지 않는다(527차)
    case 'CIRCLE':
      return e.radius > 0 ? e.radius * TAU : 0;
    case 'ARC':
      return e.radius > 0 ? e.radius * ccwSweep(e.startAngle, e.endAngle) : 0;
    case 'LWPOLYLINE':
      return polyLength(lwVertices(e), e.closed);
    case 'POLYLINE':
      if (e.kind === '3d') return curveLength3(e);
      if (e.kind !== '2d') return null;
      return polyLength(polyDrawnBulgeVerts(e), (e.flags & 1) !== 0);
    // 747차: 타원·타원호·3D 폴리선도 길이 합계에 든다(전에는 말없이 빠졌다)
    case 'ELLIPSE':
    case 'SPLINE':
      return curveLength3(e);
    default:
      return null;
  }
}
