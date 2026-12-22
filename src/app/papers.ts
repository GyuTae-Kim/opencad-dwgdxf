/**
 * 플롯 용지(DWG To PDF.pc3의 전체 용지 크기와 같은 이름·크기): ISO A·B, JIS B, ANSI, ARCH, 그리고 사용자 크기.
 * 크기는 mm, 세로 방향(폭 ≤ 높이). 사용자 크기는 열쇠 USER_<폭>x<높이>로 나타낸다(목록에 없어도 된다).
 */

import { type CadDocument, type PlotSettings, tableKey } from '../core/model';

export interface Paper {
  key: string;
  label: string;
  w: number;
  h: number;
}

const IN = 25.4;

export const PAPERS: Paper[] = [
  { key: 'A4', label: 'ISO A4 (210 × 297 mm)', w: 210, h: 297 },
  { key: 'A3', label: 'ISO A3 (297 × 420 mm)', w: 297, h: 420 },
  { key: 'A2', label: 'ISO A2 (420 × 594 mm)', w: 420, h: 594 },
  { key: 'A1', label: 'ISO A1 (594 × 841 mm)', w: 594, h: 841 },
  { key: 'A0', label: 'ISO A0 (841 × 1189 mm)', w: 841, h: 1189 },
  { key: 'ISOB5', label: 'ISO B5 (176 × 250 mm)', w: 176, h: 250 },
  { key: 'ISOB4', label: 'ISO B4 (250 × 353 mm)', w: 250, h: 353 },
  { key: 'ISOB3', label: 'ISO B3 (353 × 500 mm)', w: 353, h: 500 },
  { key: 'ISOB2', label: 'ISO B2 (500 × 707 mm)', w: 500, h: 707 },
  { key: 'ISOB1', label: 'ISO B1 (707 × 1000 mm)', w: 707, h: 1000 },
  { key: 'ISOB0', label: 'ISO B0 (1000 × 1414 mm)', w: 1000, h: 1414 },
  { key: 'JISB5', label: 'JIS B5 (182 × 257 mm)', w: 182, h: 257 },
  { key: 'JISB4', label: 'JIS B4 (257 × 364 mm)', w: 257, h: 364 },
  { key: 'LETTER', label: 'Letter (8.5 × 11 in)', w: 8.5 * IN, h: 11 * IN },
  { key: 'LEGAL', label: 'Legal (8.5 × 14 in)', w: 8.5 * IN, h: 14 * IN },
  { key: 'TABLOID', label: 'Tabloid / ANSI B (11 × 17 in)', w: 11 * IN, h: 17 * IN },
  { key: 'ANSIC', label: 'ANSI C (17 × 22 in)', w: 17 * IN, h: 22 * IN },
  { key: 'ANSID', label: 'ANSI D (22 × 34 in)', w: 22 * IN, h: 34 * IN },
  { key: 'ANSIE', label: 'ANSI E (34 × 44 in)', w: 34 * IN, h: 44 * IN },
  { key: 'ARCHA', label: 'ARCH A (9 × 12 in)', w: 9 * IN, h: 12 * IN },
  { key: 'ARCHB', label: 'ARCH B (12 × 18 in)', w: 12 * IN, h: 18 * IN },
  { key: 'ARCHC', label: 'ARCH C (18 × 24 in)', w: 18 * IN, h: 24 * IN },
  { key: 'ARCHD', label: 'ARCH D (24 × 36 in)', w: 24 * IN, h: 36 * IN },
  { key: 'ARCHE1', label: 'ARCH E1 (30 × 42 in)', w: 30 * IN, h: 42 * IN },
  { key: 'ARCHE', label: 'ARCH E (36 × 48 in)', w: 36 * IN, h: 48 * IN },
];

const USER_RE = /^USER_(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/;
const fmt = (v: number) => String(+v.toFixed(2));

/**
 * 용지 크기 글 「w × h mm」(소수 둘째까지·끝 0 뺌 — AutoCAD 매체 이름 `mediaName`도 둘째). 페이지 설정 관리자 세부 글·플롯 「배치 용지」 항목·
 * 사용자 크기 이름이 함께 쓴다(558차 — 전에는 관리자 둘째·플롯 첫째로 같은 용지를 다른 글로 보였다). 저장 값(PLOTSETTINGS 44·45)은
 * 용지 단위(72)와 상관없이 mm라 늘 「mm」를 붙인다(전에는 관리자가 인치 배치에서 mm 값에 「in」을 붙였다).
 */
export function paperSizeText(w: number, h: number): string {
  return `${fmt(w)} × ${fmt(h)} mm`;
}

/** 사용자 크기 용지 열쇠(mm, 짧은 변이 폭). 크기가 맞지 않으면 null */
export function userPaperKey(w: number, h: number): string | null {
  if (!(w > 0 && h > 0 && w <= 20000 && h <= 20000)) return null;
  const a = Math.min(w, h);
  const b = Math.max(w, h);
  return `USER_${fmt(a)}x${fmt(b)}`;
}

/** 열쇠 → 용지(목록 또는 사용자 크기). 모르면 null */
export function paperOf(key: string | undefined): Paper | null {
  if (!key) return null;
  const p = PAPERS.find((x) => x.key === key);
  if (p) return p;
  const m = USER_RE.exec(key);
  if (!m) return null;
  const w = Number(m[1]);
  const h = Number(m[2]);
  return { key, label: `사용자 크기 (${paperSizeText(w, h)})`, w, h };
}

/** 크기(mm, 방향 무관)에 맞는 목록 용지 열쇠(없으면 null) */
export function paperKeyOfSize(w: number, h: number): string | null {
  const a = Math.min(w, h);
  const b = Math.max(w, h);
  return PAPERS.find((x) => Math.abs(x.w - a) < 1 && Math.abs(x.h - b) < 1)?.key ?? null;
}

/**
 * 인치 용지의 매체 이름. Letter는 DWG To PDF.pc3의 정식 이름 ANSI_A(AutoCAD Imperial 견본 도면의 페이지 설정 50개가 이 이름,
 * "Letter_(…)"는 시스템 프린터식 이름이라 PC3 이름으로 둔다)
 */
const INCH_NAMES: Record<string, string> = { LETTER: 'ANSI_A', LEGAL: 'Legal', TABLOID: 'ANSI_B', ANSIC: 'ANSI_C', ANSID: 'ANSI_D', ANSIE: 'ANSI_E' };

/** AutoCAD식 용지 이름(DWG To PDF.pc3, w·h는 놓인 방향 그대로) */
export function mediaName(key: string, w: number, h: number): string {
  const mm = `(${w.toFixed(2)}_x_${h.toFixed(2)}_MM)`;
  const inch = `(${(w / IN).toFixed(2)}_x_${(h / IN).toFixed(2)}_Inches)`;
  if (/^A\d$/.test(key)) return `ISO_full_bleed_${key}_${mm}`;
  if (/^ISOB\d$/.test(key)) return `ISO_full_bleed_${key.slice(3)}_${mm}`;
  if (/^JISB\d$/.test(key)) return `JIS_${key.slice(3)}_${mm}`;
  if (/^ARCH/.test(key)) return `ARCH_full_bleed_${key.slice(4)}_${inch}`;
  if (USER_RE.test(key)) return `UserDefinedMetric_${mm}`;
  return `${INCH_NAMES[key] ?? key}_${inch}`;
}

// ---------------------------------------------------------------------------
// 페이지 설정(PLOTSETTINGS)의 값
// ---------------------------------------------------------------------------

/** DXF 75 표준 축척 번호 → "용지:단위"(미터·비율 축척만) */
export const STD_SCALES: Record<number, string> = { 16: '1:1', 17: '1:2', 18: '1:4', 19: '1:8', 20: '1:10', 21: '1:16', 22: '1:20', 23: '1:30', 24: '1:40', 25: '1:50', 26: '1:100', 27: '2:1', 28: '4:1', 29: '8:1', 30: '10:1', 31: '100:1', 32: '1000:1' };

/** 페이지 설정의 축척: 'fit'(용지에 맞춤) 또는 "용지:단위" */
export function setupScale(p: PlotSettings): string {
  if (p.flags & 16) {
    if (p.standardScaleType === 0) return 'fit';
    const std = STD_SCALES[p.standardScaleType];
    if (std) return std;
  }
  const n = (v: number) => +(v > 0 ? v : 1).toFixed(6) || 1;
  return `${n(p.scaleNumerator)}:${n(p.scaleDenominator)}`;
}

/** 용지를 r(DXF 73 — 90° 단위)로 돌려 놓았을 때의 인쇄 여백(mm): 왼쪽 · 아래 · 오른쪽 · 위 */
export function turnedMargins(m: PlotSettings['margins'], r: number): PlotSettings['margins'] {
  return [0, 1, 2, 3].map((i) => m[(((i - r) % 4) + 4) % 4] ?? 0) as PlotSettings['margins'];
}

/** 페이지 설정의 용지를 pw × ph로 놓았을 때의 인쇄 여백(mm). 다른 크기의 용지이거나 여백이 없으면 null */
export function marginsOn(p: PlotSettings | undefined, pw: number, ph: number): PlotSettings['margins'] | null {
  if (!p || !p.margins.some((v) => v > 0)) return null;
  const is = (w: number, h: number) => Math.abs(w - pw) < 1 && Math.abs(h - ph) < 1;
  const { paperWidth: w, paperHeight: h, rotation: r } = p;
  if (r & 1 ? is(h, w) : is(w, h)) return turnedMargins(p.margins, r);
  return r & 1 ? (is(w, h) ? turnedMargins(p.margins, r ^ 1) : null) : is(h, w) ? turnedMargins(p.margins, r ^ 1) : null;
}

/** 플롯 간격띄우기(DXF 46 · 47, mm)를 놓인 용지의 가로 · 세로로. 90° · 270°로 돌린 용지는 46이 세로다(AutoCAD가 저장한 배치의 한계와 맞춤) */
export function plotOffset(p: Pick<PlotSettings, 'plotOrigin' | 'rotation'>): { x: number; y: number } {
  return p.rotation & 1 ? { x: p.plotOrigin.y, y: p.plotOrigin.x } : { x: p.plotOrigin.x, y: p.plotOrigin.y };
}

/** 페이지 설정이 쓰는 플롯 스타일 표. 「플롯 스타일로 플롯」(플래그 32)이 꺼져 있으면 이름이 있어도 쓰지 않는다 */
export function usedStyleSheet(p: PlotSettings): string {
  return p.flags & 32 ? (p.styleSheet ?? '') : '';
}

/** 그 공간에 저장된 뷰의 범위(도면 좌표 — VIEW 복원처럼 DCS 중심 + 대상, 비틀림은 무시). 이름이 없거나 표에 없거나 다른 공간의 뷰면 null */
export function plotViewRect(doc: CadDocument, name: string | undefined, model: boolean): [number, number, number, number] | null {
  const v = name ? doc.views.get(tableKey(name)) : undefined;
  if (!v || ((v.flags & 1) === 0) !== model) return null;
  const cx = v.center.x + v.viewTarget.x;
  const cy = v.center.y + v.viewTarget.y;
  return [cx - v.width / 2, cy - v.height / 2, cx + v.width / 2, cy + v.height / 2];
}
