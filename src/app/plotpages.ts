/**
 * 출력 쪽 만들기(화면 없이): 출력 설정(PlotSettings)대로 모형·배치를 쪽(Page)으로 그린다. 대화상자·명령은 plot.ts(PLOT·PREVIEW·PUBLISH)에 있다.
 * 편집기 App과 DWG PDF 변환 쪽(src/convert/pdf-make.ts)의 가벼운 호스트가 같은 길을 쓴다 — 둘이 맞추는 것은 좁은 PlotHost뿐이라
 * 변환 쪽이 편집기 조각(명령·대화상자·화면)을 끌어오지 않는다.
 */
import { ensureLayoutVariants, type VariantHost } from './psltscale';
import { ensureXrefScenes } from './refs';
import { MODEL_SPACE, type PlotSettings as PageSetup, tableKey } from '../core/model';
import type { PlotStyle } from '../render/styles';
import type { DocState } from './docstate';
import { type LayoutPlotView, type Page, type PageOptions, framePage, layoutPage, modelPage } from './export';
import type { ModelSheet } from '../edit/batch/modelsheets';
import { type PaperInfo, paperInfo } from './scene';
import { ctbByName } from './ctblib';
import { PAPERS, marginsOn, paperOf, plotOffset, plotViewRect, setupScale, usedStyleSheet } from './papers';

/**
 * 쪽을 만드는 데 쓰는 것: 변형 장면(VariantHost — 워커 그리기·열린 도면·장면 장치)에 더해 미뤄 둔 다시 그리기 끝내기, 공간 장면 마련,
 * 지금 화면 범위(모형 「화면표시」·배치 「화면표시」 플롯 영역). 편집기 App이 그대로 맞춘다
 */
export interface PlotHost extends VariantHost {
  readonly edits: { flush(st: DocState): Promise<void> };
  ensureScene(st: DocState, space: string): Promise<void>;
  readonly view: VariantHost['view'] & { visibleWorld(): [number, number, number, number] };
}

export interface PlotSettings {
  what: 'display' | 'extents' | 'window' | 'layout' | 'layouts';
  /** what이 layouts일 때 플롯할 배치 블록 이름(대문자). 없으면 모든 배치 */
  layouts?: string[];
  /** 플롯 간격띄우기(mm, 인쇄 가능 영역의 왼쪽 아래 기준 — 여백을 모르는 목록 용지는 용지 구석). centered가 참이면 쓰지 않는다 */
  offset?: { x: number; y: number };
  /** 플롯의 중심(기본 참) */
  centered?: boolean;
  /** 거꾸로(180°) 플롯 */
  upsideDown?: boolean;
  /** 매수(1~) */
  copies?: number;
  paper: string;
  landscape: boolean;
  scale: string;
  plotStyle: PlotStyle;
  /** 불러온 플롯 스타일 표(CTB) 이름. 있으면 plotStyle 대신 쓴다 */
  ctb?: string;
  lineweights: boolean;
  format: 'pdf' | 'svg';
  margin: number;
  window?: [number, number, number, number];
  /** 플롯 영역 뷰의 저장된 뷰 이름(230차 — window가 그 뷰 범위). 다음 PLOT의 처음 칸을 뷰로 되돌린다 */
  view?: string;
  /** 축척 "a:b"의 용지 단위(a mm 또는 a 인치 = 도면 단위 b). 없으면 mm */
  paperUnits?: 'mm' | 'in';
  /** 투명도 플롯 */
  transparency?: boolean;
  /** 도면 공간을 나중에 플롯(배치) */
  paperspaceLast?: boolean;
  /** 선가중치를 플롯 축척에 맞춰 늘이고 줄인다(배치) */
  scaleLineweights?: boolean;
  /** 배치 플롯 대상(대화상자의 배치·범위·화면표시·윈도우). 없으면 배치 전체 */
  area?: 'layout' | 'extents' | 'display' | 'window';
  /** 배치 플롯에서 배치의 용지를 그대로 쓴다(대화상자 용지가 목록에 없을 때) */
  keepPaper?: boolean;
}

/** 플롯 스타일 표(CTB) 이름 → 출력 색 처리 */
export function styleSheetPlotStyle(name: string | undefined): PlotStyle | null {
  const n = (name ?? '').toLowerCase();
  if (!n) return null;
  if (n.startsWith('monochrome')) return 'mono';
  if (n.startsWith('grayscale')) return 'gray';
  return 'color';
}

/** 고정 축척 "a:b"의 용지 mm / 도면 단위(AutoCAD: a 용지 단위 = b 도면 단위, 도면 단위의 실제 길이(INSUNITS)는 보지 않는다) */
export function scaleMmPerUnit(s: Pick<PlotSettings, 'scale' | 'paperUnits'>): number {
  const [a, b] = s.scale.split(':').map(Number);
  if (!(a! > 0 && b! > 0)) return 1;
  return ((s.paperUnits === 'in' ? 25.4 : 1) * a!) / b!;
}

/** 모형 출력 페이지 */
function modelPlotPage(app: PlotHost, st: DocState, s: PlotSettings, unitsPerMm: number): Page | null {
  const v = app.view;
  let rect: [number, number, number, number];
  if (s.what === 'window' && s.window) rect = s.window;
  else if (s.what === 'extents') {
    const b = st.scenes.get(MODEL_SPACE)?.bounds;
    if (!b) return null;
    rect = [b.minX, b.minY, b.maxX, b.maxY];
  } else {
    rect = v.visibleWorld();
  }
  const paper = paperOf(s.paper) ?? PAPERS[1]!;
  const pw = s.landscape ? paper.h : paper.w;
  const ph = s.landscape ? paper.w : paper.h;
  const rw = Math.max(1e-9, rect[2] - rect[0]);
  const rh = Math.max(1e-9, rect[3] - rect[1]);
  // 모형 탭의 페이지 설정과 같은 용지면 그 용지의 인쇄 여백(758차 — 전에는 늘 5 mm에 간격띄우기를 용지 구석에서 재, AutoCAD의 새 미터 도면(간격
  // 11.55, −13.65)이 아래 13.65 mm가 잘렸다)
  const own = marginsOn(st.layoutFor(MODEL_SPACE)?.plot, pw, ph);
  const [ml, mb, mr, mt] = own ?? [s.margin, s.margin, s.margin, s.margin];
  let mmPerUnit: number;
  if (s.scale === 'fit') mmPerUnit = Math.min((pw - ml - mr) / rw, (ph - mb - mt) / rh);
  else mmPerUnit = scaleMmPerUnit(s);
  // 용지 영역 밖은 자른다: 그릴 사각형을 용지에 맞게 넓히거나 줄인다
  const cx = (rect[0] + rect[2]) / 2;
  const cy = (rect[1] + rect[3]) / 2;
  const hw = (pw - ml - mr) / 2 / mmPerUnit;
  const hh = (ph - mb - mt) / 2 / mmPerUnit;
  let area: [number, number, number, number] = s.scale === 'fit' ? rect : [cx - hw, cy - hh, cx + hw, cy + hh];
  // 중심이 아니면 플롯 영역의 왼쪽 아래를 인쇄 가능 영역의 (간격띄우기 X, Y) mm에 둔다: 용지 전체에 해당하는 도면 사각형
  if (s.centered === false && s.offset) {
    const room = own || s.scale === 'fit';
    const ax = rect[0] - ((room ? ml : 0) + s.offset.x) / mmPerUnit;
    const ay = rect[1] - ((room ? mb : 0) + s.offset.y) / mmPerUnit;
    area = [ax, ay, ax + pw / mmPerUnit, ay + ph / mmPerUnit];
  }
  // 플롯 영역 밖(같은 용지 위라도)은 그리지 않는다(AutoCAD와 같다)
  return modelPage(st, area, pw * unitsPerMm, ph * unitsPerMm, mmPerUnit * unitsPerMm, unitsPerMm, pageOptions(s), true, rect);
}

/**
 * 배치의 원점 자리에 이미 든 간격띄우기(mm). AutoCAD가 저장한 배치는 한계가 간격띄우기만큼 옮겨져 있어, 용지를 그대로 그리면 벌써 그 자리다
 * (758차 — 전에는 한 번 더 옮겨, 여백을 없애려고 (−5, −17)을 준 배치가 그만큼 잘렸다). 한계가 옮겨지지 않은 배치면 0
 */
function offsetShown(p: PageSetup, paper: PaperInfo): { x: number; y: number } {
  const o = plotOffset(p);
  const k = paper.mmPerUnit;
  const has = (corner: number, margin: number, off: number) => (Math.abs(corner + margin + off) < Math.abs(corner + margin) ? off : 0);
  const [l, b] = paper.printable ? [paper.printable[0] - paper.minX, paper.printable[1] - paper.minY] : [0, 0];
  return { x: has(paper.minX * k, l * k, o.x), y: has(paper.minY * k, b * k, o.y) };
}

/** 배치 용지를 그대로 그린 쪽을 대화상자의 간격띄우기만큼 더 옮길 거리(mm) */
export function layoutShift(st: DocState, space: string, s: PlotSettings): { x: number; y: number } {
  const lay = st.layoutFor(space);
  if (!lay || s.centered !== false || !s.offset) return { x: 0, y: 0 };
  const o = offsetShown(lay.plot, paperInfo(lay, st.scenes.get(space)?.bounds ?? null));
  return { x: s.offset.x - o.x, y: s.offset.y - o.y };
}

/**
 * 배치를 대화상자 설정(용지·방향·축척·플롯 대상·간격띄우기)으로 플롯할 때의 보기. 배치의 페이지 설정과 같으면(용지·축척 같음, 배치 전체) null
 * — 배치 그대로 그린다.
 */
export function layoutView(app: PlotHost, st: DocState, space: string, s: PlotSettings, unitsPerMm: number): LayoutPlotView | null {
  const lay = st.layoutFor(space);
  if (!lay) return null;
  const scene = st.scenes.get(space);
  const paper = paperInfo(lay, scene?.bounds ?? null);
  const lw = (paper.maxX - paper.minX) * paper.mmPerUnit;
  const lh = (paper.maxY - paper.minY) * paper.mmPerUnit;
  const pp = s.keepPaper ? null : paperOf(s.paper);
  // 배치 용지를 그대로 쓸 때도 방향을 바꾸면 돌린다
  const flip = !pp && s.landscape !== lw >= lh;
  const pw = pp ? (s.landscape ? pp.h : pp.w) : flip ? lh : lw;
  const ph = pp ? (s.landscape ? pp.w : pp.h) : flip ? lw : lh;
  const area = s.area ?? 'layout';
  const lwUnit = lay.plot.paperUnits === 0 ? 25.4 : 1;
  const one = s.scale !== 'fit' && Math.abs(scaleMmPerUnit(s) / paper.mmPerUnit - 1) < 1e-6 && !(s.scaleLineweights && Math.abs(paper.mmPerUnit - lwUnit) > 1e-9);
  if (area === 'layout' && one && Math.abs(pw - lw) < 1 && Math.abs(ph - lh) < 1) return null;
  let region: [number, number, number, number];
  if (area === 'extents' && scene?.bounds) region = [scene.bounds.minX, scene.bounds.minY, scene.bounds.maxX, scene.bounds.maxY];
  else if (area === 'window' && s.window) region = s.window;
  else if (area === 'display' && st.displaySpace === space) region = app.view.visibleWorld();
  else region = [paper.minX, paper.minY, paper.maxX, paper.maxY];
  const rw = Math.max(1e-9, region[2] - region[0]);
  const rh = Math.max(1e-9, region[3] - region[1]);
  const own = marginsOn(lay.plot, pw, ph);
  const [ml, mb, mr, mt] = own ?? [s.margin, s.margin, s.margin, s.margin];
  const mmPer = s.scale === 'fit' ? Math.min((pw - ml - mr) / rw, (ph - mb - mt) / rh) : scaleMmPerUnit(s);
  const k = mmPer * unitsPerMm;
  const W = pw * unitsPerMm;
  const H = ph * unitsPerMm;
  const centered = s.centered !== false;
  // 배치 전체는 용지 구석끼리(배치에 든 간격띄우기는 빼고), 다른 영역은 그 왼쪽 아래를 인쇄 가능 영역의 간격띄우기 자리에
  const room = own || s.scale === 'fit';
  const at = area === 'layout' ? layoutShift(st, space, s) : { x: (room ? ml : 0) + (s.offset?.x ?? 0), y: (room ? mb : 0) + (s.offset?.y ?? 0) };
  const offX = centered ? (W - rw * k) / 2 : at.x * unitsPerMm;
  const offY = centered ? (H - rh * k) / 2 : H - at.y * unitsPerMm - rh * k;
  return { width: W, height: H, region, k, offX, offY, lwFactor: s.scaleLineweights ? mmPer / lwUnit : 1 };
}

export function pageOptions(s: PlotSettings): PageOptions {
  const ctb = ctbByName(s.ctb);
  const common = {
    lineweights: s.lineweights,
    transparency: !!s.transparency,
    paperspaceLast: !!s.paperspaceLast,
    ...(s.what === 'extents' || (s.what === 'layout' && s.area === 'extents') ? { wholeEdges: true } : {}),
  };
  return ctb ? { ctb, ...common } : { plotStyle: s.plotStyle, ...common };
}

/**
 * 배치(모형 탭 포함)의 페이지 설정(PLOTSETTINGS)이 정한 출력 색·선가중치·그리는 차례 — PLOT 대화상자가 그 배치의 페이지 설정으로 채우는 값과 같다
 * (pagesetup-ui.ts pageFormOf → plot.ts plotSettingsOfForm: 플롯 스타일 표는 이 브라우저에 불러 둔 CTB가 있으면 그 펜, 없으면 이름으로
 * monochrome·grayscale·그 밖은 색 그대로 — 「플롯 스타일로 플롯」(32)이 꺼져 있으면 표를 쓰지 않는다(758차), 선가중치는 「객체의 선가중치 플롯」(128)·
 * 「플롯 스타일로 플롯」(32) 비트, 도면 공간 나중(512)).
 * 페이지 설정이 없으면(이름도 용지도 없음) 색 그대로·선가중치 켬. mono면 플롯 스타일 표 대신 흑백(monochrome.ctb와 같다)
 */
export function setupPlotSettings(p: PageSetup | undefined, mono = false): Pick<PlotSettings, 'plotStyle' | 'ctb' | 'lineweights' | 'paperspaceLast'> {
  const unset = !p || (!p.pageSetupName && !(p.paperWidth > 0));
  const sheet = unset ? '' : usedStyleSheet(p);
  const ctb = mono ? undefined : ctbByName(sheet);
  return {
    plotStyle: mono ? 'mono' : ctb ? 'color' : (styleSheetPlotStyle(sheet) ?? 'color'),
    ctb: ctb?.name,
    lineweights: unset || (p.flags & 128) !== 0 || (p.flags & 32) !== 0,
    paperspaceLast: !unset && (p.flags & 512) !== 0,
  };
}

/** 배치의 페이지 설정대로의 쪽 선택(setupPlotSettings → pageOptions) */
export function setupPageOptions(p: PageSetup | undefined, mono = false): PageOptions {
  return pageOptions({ what: 'layouts', paper: '', landscape: true, scale: '1:1', format: 'pdf', margin: 5, ...setupPlotSettings(p, mono) });
}

/** 쪽을 180° 돌린다(대칭으로 플롯) */
export function turnPage(p: Page): void {
  const W = p.width;
  const H = p.height;
  for (const L of p.layers) {
    const m = L.m;
    L.m = [-m[0], -m[1], -m[2], -m[3], W - m[4], H - m[5]];
    if (L.clipPx) L.clipPx = [W - L.clipPx[2], H - L.clipPx[3], W - L.clipPx[0], H - L.clipPx[1]];
    const turn = (c: number[]) => c.map((v, i) => (i & 1 ? H - v : W - v));
    if (L.clipPoly) L.clipPoly = turn(L.clipPoly);
    if (L.clips) L.clips = L.clips.map(turn);
  }
}

/** 배치의 페이지 설정이 고른 플롯 영역(범위·윈도우·뷰)과 그 축척·간격띄우기. 배치 전체면 null — 용지 그대로 그린다 */
function sheetSettings(st: DocState, key: string): PlotSettings | null {
  const p = st.layoutFor(key)?.plot;
  if (!p || !(p.paperWidth > 0 && p.paperHeight > 0)) return null;
  const window: PlotSettings['window'] | null = p.plotType === 4 ? [p.windowMin.x, p.windowMin.y, p.windowMax.x, p.windowMax.y] : p.plotType === 3 ? plotViewRect(st.doc, p.plotViewName, false) : null;
  const area = p.plotType === 1 && st.scenes.get(key)?.bounds ? 'extents' : window && window[2] > window[0] && window[3] > window[1] ? 'window' : null;
  if (!area) return null;
  const [w, h] = p.rotation & 1 ? [p.paperHeight, p.paperWidth] : [p.paperWidth, p.paperHeight];
  return {
    what: 'layout',
    area,
    ...(window && { window }),
    paper: '',
    keepPaper: true,
    landscape: w >= h,
    scale: setupScale(p),
    paperUnits: p.paperUnits === 0 ? 'in' : 'mm',
    centered: (p.flags & 4) !== 0,
    offset: plotOffset(p),
    scaleLineweights: (p.flags & 64) !== 0,
    plotStyle: 'color',
    lineweights: true,
    format: 'pdf',
    margin: 5,
  };
}

/**
 * 배치 하나를 그 페이지 설정대로(PUBLISH와 같다) 쪽으로: 용지 그대로, 또는 페이지 설정이 고른 플롯 영역을 그 축척으로(758차 — 전에는 늘 용지 그대로라
 * A1 배치를 A3에 맞춰 뽑게 저장한 도면이 A3 구석만 나왔다). 배치 장면과 뷰포트의 변형 장면(PSLTSCALE·주석 축척)을 먼저 마련한다.
 * 모형 장면은 부르는 쪽이 마련한다(뷰포트가 모형을 그린다)
 */
export async function layoutSheet(app: PlotHost, st: DocState, key: string, unitsPerMm: number, opt: PageOptions): Promise<Page | null> {
  await app.ensureScene(st, key);
  await ensureLayoutVariants(app, st, key);
  await ensureXrefScenes(st, key);
  const space = tableKey(key);
  const s = sheetSettings(st, space);
  const view = s && layoutView(app, st, space, s, unitsPerMm);
  const page = layoutPage(st, space, unitsPerMm, view && s.area === 'extents' ? { ...opt, wholeEdges: true } : opt, view ?? undefined);
  // 거꾸로 놓은(DXF 73 = 2 · 3) 배치는 PLOT처럼 쪽을 돌린다(759차 — 전에는 게시와 PDF 변환이 바로 냈다)
  if (page && (st.layoutFor(space)?.plot.rotation ?? 0) & 2) turnPage(page);
  return page;
}

/** 모형에 든 도면마다 한 쪽(797차): 테두리를 바로 세워 그 용지의 가운데에 그 축척으로 놓는다 */
export async function sheetPages(app: PlotHost, st: DocState, sheets: readonly ModelSheet[], unitsPerMm: number, opt: PageOptions): Promise<Page[]> {
  await app.edits.flush(st);
  await app.ensureScene(st, MODEL_SPACE);
  await ensureXrefScenes(st, MODEL_SPACE);
  return sheets.flatMap(({ corners: [a, , c], w, h, turn, paper, per }) => framePage(st, { cx: (a.x + c.x) / 2, cy: (a.y + c.y) / 2, w, h, turn }, paper.w * unitsPerMm, paper.h * unitsPerMm, unitsPerMm / per, unitsPerMm, opt) ?? []);
}

/** 설정대로 쪽들을 그린다(장면이 없으면 그려 온다). 간격띄우기·스탬프·매수와 한 쪽의 거꾸로는 plot.ts plotPages가 덧댄다. drew는 쪽 하나를 그릴 때마다(진행 — 716차) */
export async function drawPages(app: PlotHost, st: DocState, s: PlotSettings, unitsPerMm: number, drew?: () => Promise<void>): Promise<Page[]> {
  await app.edits.flush(st);
  const opt = pageOptions(s);
  const pages: Page[] = [];
  if (s.what === 'layouts') {
    const pick = s.layouts?.length ? new Set(s.layouts.map((x) => x.toUpperCase())) : null;
    const lays = st.layouts.filter((l) => tableKey(l.blockName) !== MODEL_SPACE && (!pick || pick.has(tableKey(l.blockName)))).sort((a, b) => a.tabOrder - b.tabOrder);
    if (lays.length) await app.ensureScene(st, MODEL_SPACE);
    for (const l of lays) {
      const p = await layoutSheet(app, st, l.blockName, unitsPerMm, opt);
      if (p) pages.push(p);
      await drew?.();
    }
    return pages;
  }
  if (s.what === 'layout' && st.onLayout) {
    await ensureLayoutVariants(app, st, st.displaySpace);
    await ensureXrefScenes(st, st.displaySpace);
    const p = layoutPage(st, st.displaySpace, unitsPerMm, opt, layoutView(app, st, st.displaySpace, s, unitsPerMm) ?? undefined);
    if (p) pages.push(p);
    await drew?.();
    return pages;
  }
  // 모형 장면이 아직 없을 수 있다(PUBLISH가 열어만 둔 다른 도면의 모형 시트 등) — 범위·장면을 쓰기 전에 만든다
  await app.ensureScene(st, MODEL_SPACE);
  await ensureXrefScenes(st, MODEL_SPACE);
  const p = modelPlotPage(app, st, s, unitsPerMm);
  if (p) pages.push(p);
  await drew?.();
  return pages;
}
