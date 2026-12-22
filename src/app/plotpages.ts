/**
 * 출력 쪽 만들기(화면 없이): 출력 설정(PlotSettings)대로 모형·배치를 쪽(Page)으로 그린다. 대화상자·명령은 plot.ts(PLOT·PREVIEW·PUBLISH)에 있다.
 * 편집기 App과 DWG PDF 변환 쪽(src/convert/pdf-make.ts)의 가벼운 호스트가 같은 길을 쓴다 — 둘이 맞추는 것은 좁은 PlotHost뿐이라
 * 변환 쪽이 편집기 조각(명령·대화상자·화면)을 끌어오지 않는다.
 */
import { ensureLayoutVariants, type VariantHost } from './psltscale';
import { MODEL_SPACE, type PlotSettings as PageSetup, tableKey } from '../core/model';
import type { PlotStyle } from '../render/styles';
import type { DocState } from './docstate';
import { type LayoutPlotView, type Page, type PageOptions, layoutPage, modelPage } from './export';
import { paperInfo } from './scene';
import { ctbByName } from './ctblib';
import { PAPERS, paperOf } from './papers';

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
  /** 플롯 간격띄우기(mm, 용지 왼쪽 아래 기준). centered가 참이면 쓰지 않는다 */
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
  let mmPerUnit: number;
  if (s.scale === 'fit') mmPerUnit = Math.min((pw - 2 * s.margin) / rw, (ph - 2 * s.margin) / rh);
  else mmPerUnit = scaleMmPerUnit(s);
  // 용지 영역 밖은 자른다: 그릴 사각형을 용지에 맞게 넓히거나 줄인다
  const cx = (rect[0] + rect[2]) / 2;
  const cy = (rect[1] + rect[3]) / 2;
  const hw = (pw - 2 * s.margin) / 2 / mmPerUnit;
  const hh = (ph - 2 * s.margin) / 2 / mmPerUnit;
  let area: [number, number, number, number] = s.scale === 'fit' ? rect : [cx - hw, cy - hh, cx + hw, cy + hh];
  // 중심이 아니면 플롯 영역의 왼쪽 아래를 용지의 (간격띄우기 X, Y) mm에 둔다: 용지 전체에 해당하는 도면 사각형
  if (s.centered === false && s.offset) {
    const ax = rect[0] - s.offset.x / mmPerUnit;
    const ay = rect[1] - s.offset.y / mmPerUnit;
    area = [ax, ay, ax + pw / mmPerUnit, ay + ph / mmPerUnit];
  }
  // 플롯 영역 밖(같은 용지 위라도)은 그리지 않는다(AutoCAD와 같다)
  return modelPage(st, area, pw * unitsPerMm, ph * unitsPerMm, mmPerUnit * unitsPerMm, unitsPerMm, pageOptions(s), true, rect);
}

/**
 * 배치를 대화상자 설정(용지·방향·축척·플롯 대상·간격띄우기)으로 플롯할 때의 보기. 배치의 페이지 설정과 같으면(용지 같음, 1:1, 배치 전체) null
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
  const one = s.scale !== 'fit' && Math.abs(scaleMmPerUnit(s) - paper.mmPerUnit) < 1e-9;
  if (area === 'layout' && one && Math.abs(pw - lw) < 1 && Math.abs(ph - lh) < 1) return null;
  let region: [number, number, number, number];
  if (area === 'extents' && scene?.bounds) region = [scene.bounds.minX, scene.bounds.minY, scene.bounds.maxX, scene.bounds.maxY];
  else if (area === 'window' && s.window) region = s.window;
  else if (area === 'display' && st.displaySpace === space) region = app.view.visibleWorld();
  else region = [paper.minX, paper.minY, paper.maxX, paper.maxY];
  const rw = Math.max(1e-9, region[2] - region[0]);
  const rh = Math.max(1e-9, region[3] - region[1]);
  const mmPer = s.scale === 'fit' ? Math.min((pw - 2 * s.margin) / rw, (ph - 2 * s.margin) / rh) : scaleMmPerUnit(s);
  const k = mmPer * unitsPerMm;
  const W = pw * unitsPerMm;
  const H = ph * unitsPerMm;
  const centered = s.centered !== false;
  const offX = centered ? (W - rw * k) / 2 : (s.offset?.x ?? 0) * unitsPerMm;
  const offY = centered ? (H - rh * k) / 2 : H - (s.offset?.y ?? 0) * unitsPerMm - rh * k;
  return { width: W, height: H, region, k, offX, offY, lwFactor: s.scaleLineweights ? mmPer / paper.mmPerUnit : 1 };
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
 * monochrome·grayscale·그 밖은 색 그대로, 선가중치는 「객체의 선가중치 플롯」(128)·「플롯 스타일로 플롯」(32) 비트, 도면 공간 나중(512)).
 * 페이지 설정이 없으면(이름도 용지도 없음) 색 그대로·선가중치 켬. mono면 플롯 스타일 표 대신 흑백(monochrome.ctb와 같다)
 */
export function setupPlotSettings(p: PageSetup | undefined, mono = false): Pick<PlotSettings, 'plotStyle' | 'ctb' | 'lineweights' | 'paperspaceLast'> {
  const unset = !p || (!p.pageSetupName && !(p.paperWidth > 0));
  const ctb = mono || unset ? undefined : ctbByName(p.styleSheet);
  return {
    plotStyle: mono ? 'mono' : ctb ? 'color' : ((unset ? null : styleSheetPlotStyle(p.styleSheet)) ?? 'color'),
    ctb: ctb?.name,
    lineweights: unset || (p.flags & 128) !== 0 || (p.flags & 32) !== 0,
    paperspaceLast: !unset && (p.flags & 512) !== 0,
  };
}

/** 배치의 페이지 설정대로의 쪽 선택(setupPlotSettings → pageOptions) */
export function setupPageOptions(p: PageSetup | undefined, mono = false): PageOptions {
  return pageOptions({ what: 'layouts', paper: '', landscape: true, scale: '1:1', format: 'pdf', margin: 5, ...setupPlotSettings(p, mono) });
}

/**
 * 배치 하나를 그 페이지 설정의 용지 그대로(1:1, 배치 전체 — PUBLISH와 같다) 쪽으로. 배치 장면과 뷰포트의 변형 장면(PSLTSCALE·주석 축척)을 먼저 마련한다.
 * 모형 장면은 부르는 쪽이 마련한다(뷰포트가 모형을 그린다)
 */
export async function layoutSheet(app: PlotHost, st: DocState, key: string, unitsPerMm: number, opt: PageOptions): Promise<Page | null> {
  await app.ensureScene(st, key);
  await ensureLayoutVariants(app, st, key);
  return layoutPage(st, tableKey(key), unitsPerMm, opt);
}

/** 설정대로 쪽들을 그린다(장면이 없으면 그려 온다). 간격띄우기·거꾸로·스탬프·매수는 plot.ts plotPages가 덧댄다. drew는 쪽 하나를 그릴 때마다(진행 — 716차) */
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
    const p = layoutPage(st, st.displaySpace, unitsPerMm, opt, layoutView(app, st, st.displaySpace, s, unitsPerMm) ?? undefined);
    if (p) pages.push(p);
    await drew?.();
    return pages;
  }
  // 모형 장면이 아직 없을 수 있다(PUBLISH가 열어만 둔 다른 도면의 모형 시트 등) — 범위·장면을 쓰기 전에 만든다
  await app.ensureScene(st, MODEL_SPACE);
  const p = modelPlotPage(app, st, s, unitsPerMm);
  if (p) pages.push(p);
  await drew?.();
  return pages;
}
