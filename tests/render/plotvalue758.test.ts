/**
 * 758차: 페이지 설정의 값(축척 · 간격띄우기 · 여백 · 플롯 영역 · 플롯 스타일)과 곡선을 PDF에 적힌 좌표(mm, 용지 왼쪽 아래가 원점)와 선 굵기로 잰다.
 * 표는 docs/CHANGELOG.md 758차 절. 753차가 이미 잰 값(뷰포트 1:50 · 비틀림 · 선종류 · 범위 가장자리)은 plotvalue753.test.ts
 */
import { describe, expect, it } from 'vitest';
import type { CadDocument, Entity, PlotSettings as PageSetup } from '../../src/core/model';
import { MODEL_SPACE, PAPER_SPACE, entityDefaults } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { DocState } from '../../src/app/docstate';
import { dictVarOps } from '../../src/edit/annoscale/vars';
import { EditSession } from '../../src/edit/session';
import type { EngineClient } from '../../src/app/engine';
import { type Page, PT_PER_MM, exportPageSvg, layoutPage, pdfContent } from '../../src/app/export';
import { finePage } from '../../src/app/finepage';
import { type PlotSettings, initialPlotForm, keepSettings, plotPages, plotSettingsOfForm, previousSettings, setupSettings } from '../../src/app/plot';
import { layoutSheet, setupPlotSettings } from '../../src/app/plotpages';
import { type PageForm, layoutPlotOps, pageFormOf, pageSettingsOf } from '../../src/app/pagesetup-ui';
import { paperInfo } from '../../src/app/scene';
import { turnedMargins } from '../../src/app/papers';

const fakeRenderer = { upload: () => ({}), dispose: () => {} } as never;
let seq = 0x4000;
const H = () => (seq++).toString(16).toUpperCase();
const ent = (e: Record<string, unknown>): Entity => ({ ...entityDefaults(), handle: H(), ...e }) as unknown as Entity;
const P = (x: number, y: number) => ({ x, y, z: 0 });
const line = (x0: number, y0: number, x1: number, y1: number, o: Record<string, unknown> = {}) => ent({ type: 'LINE', start: P(x0, y0), end: P(x1, y1), ...o });
const circle = (x: number, y: number, radius: number, o: Record<string, unknown> = {}) => ent({ type: 'CIRCLE', center: P(x, y), radius, normal: { x: 0, y: 0, z: 1 }, thickness: 0, ...o });
const vport = (o: Record<string, unknown> = {}) => ent({ type: 'VIEWPORT', layer: 'VP', paperSpace: true, center: P(200, 150), width: 200, height: 100, status: 2, id: 2, viewCenter: { x: 1000, y: 500 }, snapBase: { x: 0, y: 0 }, snapSpacing: { x: 1, y: 1 }, gridSpacing: { x: 1, y: 1 }, viewDirection: { x: 0, y: 0, z: 1 }, viewTarget: P(0, 0), lensLength: 50, frontClip: 0, backClip: 0, viewHeight: 5000, snapAngle: 0, twistAngle: 0, circleSides: 100, flags: 32864, frozenLayers: [], renderMode: 0, ucsPerViewport: false, ...o });
const PLAIN: Partial<PageSetup> = { paperName: 'ISO_full_bleed_A3_(420.00_x_297.00_MM)', paperWidth: 420, paperHeight: 297, rotation: 0, paperUnits: 1, margins: [0, 0, 0, 0], plotOrigin: { x: 0, y: 0 }, scaleNumerator: 1, scaleDenominator: 1, standardScaleType: 16, plotType: 5, flags: 688, styleSheet: '' };
const defaults: PageForm = { paper: 'A3', landscape: true, upsideDown: false, styleSheet: '', area: 'display', scale: 'fit', offsetX: 0, offsetY: 0, centered: true, lineweights: true, scaleLineweights: false, paperUnits: 'mm', plotTransparency: false, paperspaceLast: false };
type Rect = [number, number, number, number];

interface Sheet {
  model?: Entity[];
  paper?: Entity[];
  /** 배치 · 모형 탭의 페이지 설정 */
  layout?: Partial<PageSetup>;
  tab?: Partial<PageSetup>;
  limits?: Rect;
  tweak?: (d: CadDocument) => void;
}
function open(o: Sheet) {
  const doc = createNewDocument('metric');
  const lay = doc.layouts.find((l) => l.blockName.toUpperCase() === PAPER_SPACE)!;
  const tab = doc.layouts.find((l) => l.blockName.toUpperCase() === MODEL_SPACE)!;
  Object.assign(lay.plot, PLAIN, o.layout);
  if (o.tab) Object.assign(tab.plot, o.tab);
  const lim = o.limits ?? [0, 0, 420, 297];
  lay.limitsMin = { x: lim[0], y: lim[1] };
  lay.limitsMax = { x: lim[2], y: lim[3] };
  for (const n of ['A', 'VP']) doc.layers.set(n, { ...doc.layers.get('0')!, name: n, handle: H() });
  doc.layers.get('VP')!.plot = false;
  o.tweak?.(doc);
  doc.blocks.get(MODEL_SPACE)!.entities.push(...(o.model ?? []));
  doc.blocks.get(PAPER_SPACE)!.entities = [vport({ id: 1, center: P(210, 148.5), width: 420, height: 297, viewCenter: { x: 210, y: 148.5 }, viewHeight: 297 }), ...(o.paper ?? [])];
  const st = new DocState(1, doc, 't.dwg', 0, 0);
  st.session = new EditSession(doc, () => {});
  const scene = (space: string, ltFactor?: number, anno: object = {}, fine?: { tolerance: number; focus: Rect }) => {
    const b = buildSpace(doc, space, { text: new TextEngine(null), ltFactor, ...anno, ...(fine && { ...fine, hatchRegion: fine.focus }) });
    return { list: b.list, styles: b.styles.specs, layers: b.layers, layerIndex: [...b.layerIndex] as [string, number][], warnings: b.warnings, ms: 0, annotative: b.annotative ?? 0 };
  };
  for (const space of [MODEL_SPACE, PAPER_SPACE]) st.addScene(fakeRenderer, scene(space), space);
  const engine = { build: async (_id: number, space: string, lt?: number, anno?: object, fine?: never) => scene(space, lt, anno, fine) } as unknown as Pick<EngineClient, 'build'>;
  const app = { edits: { flush: async () => {} }, ensureScene: async () => {}, engine, docs: [st], view: { renderer: fakeRenderer, requestRender() {}, visibleWorld: () => [0, 0, 100, 50] } } as never;
  return { doc, st, lay, tab, app, engine };
}

const mm = (v: string) => Math.round((Number(v) / PT_PER_MM) * 100) / 100 + 0;
/** PDF 내용의 선분(mm)과 그 두께 · 색, 자르기 네모 [왼쪽, 아래, 폭, 높이] */
function read(page: Page) {
  const lines: number[][] = [];
  const width: number[] = [];
  const color: string[] = [];
  const clips: number[][] = [];
  let w = 0;
  let c = '';
  for (const l of pdfContent(page).split('\n')) {
    const pen = /^([\d. ]+) RG ([\d.]+) w$/.exec(l);
    const seg = /^(\S+) (\S+) m (\S+) (\S+) l$/.exec(l);
    const clip = /^(\S+) (\S+) (\S+) (\S+) re W n$/.exec(l);
    if (pen) [c, w] = [pen[1]!, mm(pen[2]!)];
    else if (seg) {
      lines.push(seg.slice(1).map((v) => Number(v) / PT_PER_MM));
      width.push(w);
      color.push(c);
    } else if (clip) clips.push(clip.slice(1).map(mm));
  }
  return { size: [mm(String(page.width)), mm(String(page.height))], lines, width, color, clips };
}
const near = (got: number[], want: number[], d = 0.011) => {
  expect(got).toHaveLength(want.length);
  got.forEach((v, i) => expect(Math.abs(v - want[i]!), `${got.map((x) => x.toFixed(3)).join(' ')} ≠ ${want.join(' ')}`).toBeLessThan(d));
};
/** PLOT 대화 상자를 연 그대로(또는 칸을 고쳐) 플롯 */
async function dialog(d: ReturnType<typeof open>, model: boolean, change: Partial<PageForm> = {}, rect?: Rect) {
  const { form } = initialPlotForm(model ? d.tab : d.lay, model, undefined, defaults);
  const s = plotSettingsOfForm({ ...form, ...change, ...(rect && { window: rect }) }, model, false, 'pdf', 1, true);
  if (!model) d.st.space = PAPER_SPACE;
  return read((await plotPages(d.app, d.st, s, PT_PER_MM))[0]!);
}
async function sheet(d: ReturnType<typeof open>) {
  return read((await layoutSheet(d.app, d.st, PAPER_SPACE, PT_PER_MM, { lineweights: true, plotStyle: 'color' }))!);
}

describe('모형 플롯의 여백과 간격띄우기', () => {
  // AutoCAD acadiso.dwt의 모형 탭: A4 세로, 여백 7.5 · 20, 간격띄우기 (11.55, −13.65), 용지에 맞춤
  const iso: Partial<PageSetup> = { ...PLAIN, paperName: 'ISO_A4_(210.00_x_297.00_MM)', paperWidth: 210, paperHeight: 297, margins: [7.5, 20, 7.5, 20], plotOrigin: { x: 11.55, y: -13.65 }, plotType: 1, standardScaleType: 0, flags: 11952 };

  it('AutoCAD 새 미터 도면을 그대로 플롯: 범위의 왼쪽 아래가 (7.5 + 11.55, 20 − 13.65)', async () => {
    const r = await dialog(open({ model: [line(0, 0, 100, 0), line(0, 0, 0, 50)], tab: iso }), true);
    expect(r.size).toEqual([210, 297]);
    // 인쇄 가능 폭 195 mm에 100
    near(r.lines[0]!, [19.05, 6.35, 214.05, 6.35]);
  });

  it('가운데로 두면 인쇄 가능 폭 195 mm가 용지 가운데', async () => {
    const r = await dialog(open({ model: [line(0, 0, 100, 0), line(0, 0, 0, 50)], tab: iso }), true, { centered: true });
    near(r.lines[0]!, [7.5, 99.75, 202.5, 99.75]);
  });

  it('용지를 A4 가로로 눕히면 여백도 함께 돈다(왼쪽 · 오른쪽 20, 아래 · 위 7.5)', async () => {
    const r = await dialog(open({ model: [line(0, 0, 100, 0), line(0, 0, 0, 10)], tab: iso }), true, { landscape: true, offsetX: 0, offsetY: 0 });
    near(r.lines[0]!, [20, 7.5, 277, 7.5]);
  });

  it('윈도우 · 한계 · 사용자 축척 3:7 · 인치 용지 1:48', async () => {
    const box = () => open({ model: [line(1000, 500, 1700, 500)] });
    near((await dialog(box(), true, { area: 'window', scale: '3:7', centered: false }, [900, 400, 1800, 700])).lines[0]!, [(100 * 3) / 7, (100 * 3) / 7, 300 + (100 * 3) / 7, (100 * 3) / 7]);
    // 한계 (0,0)~(2000,1000)를 A3 가로의 가운데에 1:50
    near((await dialog(box(), true, { area: 'limits', scale: '1:50', centered: true }, [0, 0, 2000, 1000])).lines[0]!, [210, 148.5, 224, 148.5]);
    near((await dialog(box(), true, { area: 'window', paper: 'TABLOID', paperUnits: 'in', scale: '1:48', centered: false }, [1000, 500, 1096, 596])).lines[0]!, [0, 0, 50.8 + (604 * 25.4) / 48, 0]);
  });
});

describe('배치 페이지 설정의 값', () => {
  it('여백을 없애려고 간격띄우기 (−5, −17)을 준 배치: 한계가 이미 그만큼 옮겨져 있어 그대로 나온다', async () => {
    // 90도로 돌린 A3(여백 왼쪽 5 · 아래 17 — 돌리면 왼쪽 17 · 아래 5). 배치의 원점이 용지 구석
    const o: Sheet = { paper: [line(10, 10, 410, 10)], layout: { paperWidth: 297, paperHeight: 420, rotation: 1, margins: [5, 17, 5, 17], plotOrigin: { x: -5, y: -17 } } };
    const r = await dialog(open(o), false);
    expect(r.size).toEqual([420, 297]);
    near(r.lines[0]!, [10, 10, 410, 10]);
    // 대화 상자에서 X를 3 mm 더 주면 그만큼만
    near((await dialog(open(o), false, { offsetX: -14 })).lines[0]!, [13, 10, 413, 10]);
    // 한계가 없는 배치(다른 프로그램이 쓴 DXF)는 여백과 간격띄우기로 센다
    expect(paperInfo(open({ ...o, limits: [0, 0, 0, 0] }).lay, null)).toMatchObject({ minX: 0, minY: 0, maxX: 420, maxY: 297 });
  });

  it('배치의 플롯 축척 1:100: 용지가 42,000 × 29,700이고 10,000은 100 mm, 선 두께는 그대로', async () => {
    const o: Sheet = { paper: [line(1000, 1000, 11000, 1000, { lineweight: 50 })], layout: { scaleDenominator: 100, standardScaleType: 26 }, limits: [0, 0, 42000, 29700] };
    const d = open(o);
    expect(paperInfo(d.lay, null)).toMatchObject({ maxX: 42000, maxY: 29700, mmPerUnit: 0.01 });
    for (const r of [await sheet(d), await dialog(d, false)]) {
      expect(r.size).toEqual([420, 297]);
      near(r.lines[0]!, [10, 10, 110, 10]);
      expect(r.width).toEqual([0.5]);
    }
    // 1000:1(배치 단위 m)
    const m = open({ paper: [line(0.01, 0.01, 0.11, 0.01)], layout: { scaleNumerator: 1000, standardScaleType: 32 }, limits: [0, 0, 0.42, 0.297] });
    near((await sheet(m)).lines[0]!, [10, 10, 110, 10]);
    // 축척은 적혀 있어도 한계가 1:1 크기인 배치는 전처럼 1:1
    expect(paperInfo(open({ ...o, limits: [0, 0, 420, 297] }).lay, null)).toMatchObject({ maxX: 420, mmPerUnit: 1 });
  });

  it('선가중치 축척을 켠 1:2 배치는 두께도 반', async () => {
    const r = await dialog(open({ paper: [line(20, 20, 220, 20, { lineweight: 50 })], layout: { scaleDenominator: 2, standardScaleType: 17, flags: 688 | 64 }, limits: [0, 0, 840, 594] }), false);
    near(r.lines[0]!, [10, 10, 110, 10]);
    expect(r.width).toEqual([0.25]);
  });

  it('게시 · 모든 배치 · DWG PDF 변환: 페이지 설정이 고른 윈도우를 용지에 맞춰', async () => {
    // A1(841 × 594)로 그린 배치를 A3에 맞춰 뽑게 저장
    const d = open({ paper: [line(0, 0, 841, 0)], layout: { plotType: 4, windowMin: { x: 0, y: 0 }, windowMax: { x: 841, y: 594 }, flags: 688 | 4, standardScaleType: 0 } });
    const k = Math.min(410 / 841, 287 / 594);
    near((await sheet(d)).lines[0]!, [210 - 420.5 * k, 148.5 - 297 * k, 210 + 420.5 * k, 148.5 - 297 * k]);
    // PLOT 대화 상자를 연 그대로와 같다
    near((await dialog(d, false)).lines[0]!, (await sheet(d)).lines[0]!);
  });

  it('간격띄우기와 축척을 배치에 적용하면 용지가 그만큼 움직이고, 다시 열어 플롯해도 같은 자리', async () => {
    const d = open({ paper: [line(0, 0, 100, 0)] });
    const before = pageFormOf(d.lay.plot, false);
    const apply = (f: Partial<PageForm>) => {
      const op = layoutPlotOps(d.lay, pageSettingsOf(d.lay.plot, { ...pageFormOf(d.lay.plot, false), ...f }, false))[0]!;
      Object.assign(d.lay, (op as { after: object }).after);
    };
    apply({ offsetX: 10, offsetY: 20, centered: false });
    expect([d.lay.limitsMin, d.lay.limitsMax]).toEqual([{ x: -10, y: -20 }, { x: 410, y: 277 }]);
    near((await dialog(d, false)).lines[0]!, [10, 20, 110, 20]);
    apply({ scale: '1:2' });
    expect(d.lay.limitsMin).toEqual({ x: -20, y: -40 });
    near((await dialog(d, false)).lines[0]!, [10, 20, 60, 20]);
    expect(before.scale).toBe('1:1');
  });

  it('용지만 바꾸면 원점은 그대로(전에 맞던 것)', () => {
    const d = open({ layout: { paperWidth: 297, paperHeight: 420, rotation: 1, margins: [5, 17, 5, 17] }, limits: [-17, -5, 403, 292] });
    const op = layoutPlotOps(d.lay, pageSettingsOf(d.lay.plot, { ...pageFormOf(d.lay.plot, false), paper: 'A2' }, false))[0] as { after: typeof d.lay };
    expect(op.after.limitsMin).toEqual({ x: -17, y: -5 });
    expect(op.after.limitsMax).toEqual({ x: 577, y: 415 });
    // 여백도 놓인 방향으로: 왼쪽 17, 아래 5
    expect(paperInfo(op.after, null).printable!.map((v) => Math.round(v))).toEqual([0, 0, 560, 410]);
  });

  it('「플롯 스타일로 플롯」이 꺼져 있으면 표를 쓰지 않는다(이름은 지킨다)', () => {
    const p = { ...open({}).lay.plot, styleSheet: 'monochrome.ctb', flags: 688 & ~32 };
    expect(setupPlotSettings(p)).toMatchObject({ plotStyle: 'color', lineweights: true });
    expect(setupPlotSettings({ ...p, flags: 688 })).toMatchObject({ plotStyle: 'mono' });
    const back = pageSettingsOf(p, pageFormOf(p, false), false);
    expect([back.styleSheet, back.flags & 32]).toEqual(['monochrome.ctb', 0]);
  });
});

describe('플롯 스타일의 농도', () => {
  it('고르는 목록의 「Screening 50%.ctb」: 빨강이 반만 진하다, Grayscale.ctb는 농도 100', async () => {
    const red = () => open({ paper: [line(0, 0, 100, 0, { color: { aci: 1 } })] });
    expect((await dialog(red(), false, { styleSheet: 'Screening 50%.ctb' })).color).toEqual(['1.000 0.502 0.502']);
    // 0.299 × 255 = 76
    expect((await dialog(red(), false, { styleSheet: 'Grayscale.ctb' })).color).toEqual(['0.298 0.298 0.298']);
    expect((await dialog(red(), false, { styleSheet: 'monochrome.ctb' })).color).toEqual(['0.000 0.000 0.000']);
  });
});

describe('PDF의 곡선(종이에서 0.03 mm 넘게 벗어나면 0.01 mm까지)', () => {
  /** 대각선 100 m(80,000 × 60,000 mm)인 도면 */
  const site = (d: CadDocument) => {
    d.header.set('$EXTMIN', { x: 0, y: 0, z: 0 });
    d.header.set('$EXTMAX', { x: 80000, y: 60000, z: 0 });
  };
  /** 선분들(없으면 틀림)이 가운데 (cx, cy) · 반지름 (rx, ry)의 타원에서 벗어난 최대 거리(mm) */
  const off = (lines: number[][], cx: number, cy: number, rx: number, ry = rx) => {
    let worst = lines.length ? 0 : Infinity;
    for (const [x0, y0, x1, y1] of lines)
      for (const [x, y] of [[x0!, y0!], [(x0! + x1!) / 2, (y0! + y1!) / 2]]) {
        const a = Math.atan2((y! - cy) / ry, (x! - cx) / rx);
        worst = Math.max(worst, Math.hypot(x! - cx - rx * Math.cos(a), y! - cy - ry * Math.sin(a)));
      }
    return worst;
  };
  const draw = async (o: Sheet) => {
    const d = open(o);
    const page = layoutPage(d.st, PAPER_SPACE, PT_PER_MM, { lineweights: true, plotStyle: 'color' })!;
    return { ...d, page, was: read(page), now: read(await finePage(d.engine, page, PT_PER_MM)) };
  };

  it('1:5 뷰포트의 반지름 100 원(종이 20 mm)과 1:50 뷰포트의 같은 원', async () => {
    const r = await draw({
      model: [circle(40000, 30000, 100)],
      paper: [vport({ center: P(100, 150), width: 100, viewCenter: { x: 40000, y: 30000 }, viewHeight: 500 }), vport({ id: 3, center: P(300, 150), width: 100, viewCenter: { x: 40000, y: 30000 }, viewHeight: 5000 })],
      tweak: site,
    });
    const of = (lines: number[][], left: boolean) => lines.filter((l) => l[0]! < 200 === left);
    expect(off(of(r.was.lines, true), 100, 150, 20)).toBeGreaterThan(0.2);
    expect(off(of(r.now.lines, true), 100, 150, 20)).toBeLessThan(0.013);
    expect(off(of(r.now.lines, false), 300, 150, 2)).toBeLessThan(0.013);
  });

  it('가로세로 배율이 다른 블록(3 × 1) 속의 원도 같은 정밀도', async () => {
    const ins = ent({ type: 'INSERT', block: 'B', insert: P(40000, 30000), scale: { x: 3, y: 1, z: 1 }, rotation: 0, normal: { x: 0, y: 0, z: 1 }, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [] });
    const r = await draw({
      model: [ins],
      paper: [vport({ viewCenter: { x: 40000, y: 30000 }, viewHeight: 500 })],
      tweak: (d) => {
        site(d);
        d.blocks.set('B', { ...d.blocks.get(MODEL_SPACE)!, name: 'B', handle: H(), recordHandle: H(), entities: [circle(0, 0, 50)] } as never);
      },
    });
    expect(off(r.was.lines, 200, 150, 30, 10)).toBeGreaterThan(0.05);
    expect(off(r.now.lines, 200, 150, 30, 10)).toBeLessThan(0.013);
  });

  it('비틀리고 뷰포트에서 얼린 도면층도 그대로: 자리 · 색 · 두께가 다시 나누기 전과 같다', async () => {
    const r = await draw({
      model: [circle(40000, 30000, 100, { layer: 'A', lineweight: 70, color: { aci: 1 } }), circle(40000, 30000, 50, { layer: 'F' })],
      paper: [vport({ viewCenter: { x: 40000 * Math.cos(0.5) - 30000 * Math.sin(0.5), y: 40000 * Math.sin(0.5) + 30000 * Math.cos(0.5) }, viewHeight: 500, twistAngle: 0.5, frozenLayers: ['F'] })],
      tweak: (d) => {
        site(d);
        d.layers.set('F', { ...d.layers.get('0')!, name: 'F', handle: H() });
      },
    });
    expect(off(r.now.lines, 200, 150, 20)).toBeLessThan(0.013);
    expect(new Set(r.now.width)).toEqual(new Set([0.7]));
    expect(new Set(r.now.color)).toEqual(new Set(['1.000 0.000 0.000']));
    expect(r.now.clips).toEqual(r.was.clips);
  });

  it('용지에 맞춘 도면은 다시 그리지 않고 그 쪽 그대로, 워커가 실패해도 그대로', async () => {
    const d = open({ model: [circle(40000, 30000, 20000)], tweak: site });
    const page = async (s: Partial<PlotSettings>) => (await plotPages(d.app, d.st, { what: 'window', window: [0, 0, 80000, 60000], paper: 'A3', landscape: true, scale: 'fit', plotStyle: 'color', lineweights: true, format: 'pdf', margin: 5, ...s }, PT_PER_MM))[0]!;
    const fit = await page({});
    expect(await finePage(d.engine, fit, PT_PER_MM)).toBe(fit);
    const big = await page({ scale: '1:5' });
    expect(await finePage({ build: () => Promise.reject(new Error('worker')) }, big, PT_PER_MM)).toBe(big);
    expect(await finePage(d.engine, big, PT_PER_MM)).not.toBe(big);
  });

  it('미리 보기(SVG, mm)와 PDF의 선이 같은 자리', async () => {
    const d = open({ model: [circle(40000, 30000, 100)], paper: [vport({ viewCenter: { x: 40000, y: 30000 }, viewHeight: 500 }), line(10, 10, 60, 40)], tweak: site });
    const at = async (u: number) => finePage(d.engine, layoutPage(d.st, PAPER_SPACE, u, { lineweights: true, plotStyle: 'color' })!, u);
    const svg = await new Response(exportPageSvg(await at(1))).text();
    const got = [...svg.matchAll(/M([\d.-]+) ([\d.-]+)L([\d.-]+) ([\d.-]+)(?=[M"])/g)].map((m) => [Number(m[1]), 297 - Number(m[2]), Number(m[3]), 297 - Number(m[4])]);
    const pdf = read(await at(PT_PER_MM)).lines;
    expect(got.length).toBeGreaterThan(40);
    expect(got).toHaveLength(pdf.length);
    got.forEach((l, i) => near(l, pdf[i]!, 0.02));
  });
});

describe('MSLTSCALE: 모형 탭의 선종류는 주석 축척만큼 늘어난다(대시 10 · 틈 5)', () => {
  const site = (o: { lts?: '0' | '1'; version?: string; ps?: 0 | 1 } = {}) => (d: CadDocument) => {
    const elements = [10, -5].map((length) => ({ length, flags: 0, scale: 1, rotation: 0, offset: { x: 0, y: 0 } }));
    d.linetypes.set('D', { name: 'D', handle: H(), flags: 0, description: '', patternLength: 15, elements });
    const s = new EditSession(d, () => {});
    for (const [n, v] of [['CANNOSCALE', '1:50'], ['MSLTSCALE', o.lts]] as const) if (v) s.commit({ label: n, ops: dictVarOps(d, n, v, () => s.newHandle()) });
    d.header.set('$PSLTSCALE', o.ps ?? 1);
    if (o.version) d.version = o.version;
  };
  const dashed = () => line(0, 500, 5000, 500, { linetype: 'D' });
  /** 1:50으로 뽑은 모형의 대시(mm) */
  const model = async (o: Parameters<typeof site>[0]) => (await dialog(open({ model: [dashed()], tweak: site(o) }), true, { area: 'window', scale: '1:50', centered: false }, [0, 0, 5000, 1000])).lines;

  it('주석 축척 1:50의 모형 5,000을 1:50으로 뽑으면 종이에서 대시 10 · 틈 5(일곱), 0이면 한 주기가 0.3 mm', async () => {
    const on = await model({});
    expect(on).toHaveLength(7);
    near(on[1]!, [15, 10, 25, 10]);
    expect(await model({ lts: '0' })).toHaveLength(334);
    // 변수가 없는 도면: 2007 형식부터 1, 그 앞은 0
    expect(await model({ version: 'AC1018' })).toHaveLength(334);
    expect(await model({ version: 'AC1018', lts: '1' })).toHaveLength(7);
    expect(await model({ version: 'AC1021' })).toHaveLength(7);
  });

  it('배치 뷰포트는 모형 탭의 배율과 상관없이 PSLTSCALE만 따른다', async () => {
    const view = async (scale: number, o: Parameters<typeof site>[0]) => (await sheet(open({ model: [dashed()], paper: [vport({ viewCenter: { x: 2500, y: 500 }, width: 300, viewHeight: 100 * scale })], tweak: site(o) }))).lines;
    const at50 = await view(50, {});
    expect(at50).toHaveLength(7);
    near(at50[1]!, [165, 150, 175, 150]);
    // 1:25 뷰포트: 종이 200 mm에 주기 15가 열셋 반
    const at25 = await view(25, {});
    expect(at25).toHaveLength(14);
    expect(at25[2]![2]! - at25[2]![0]!).toBeCloseTo(10, 1);
    // PSLTSCALE 0: 모형 길이 그대로(주기 15 = 종이 0.3 mm)
    expect(await view(50, { ps: 0 })).toHaveLength(334);
    expect(await view(50, { lts: '0' })).toHaveLength(7);
  });
});

describe('미리보기와 플롯 상자의 처음 값은 지금 페이지 설정', () => {
  it('1:1로 플롯한 뒤 배치에 1:2를 적용하면 앞 플롯의 1:1을 잇지 않고, 미리보기의 선 0–100이 종이 0–50 mm', async () => {
    const d = open({ paper: [line(0, 0, 100, 0)] });
    d.st.space = PAPER_SPACE;
    const first = setupSettings(d.st);
    expect(first).toMatchObject({ what: 'layout', scale: '1:1', plotStyle: 'color' });
    keepSettings(d.st, first);
    expect(previousSettings(d.st)).toBe(first);
    Object.assign(d.lay.plot, { scaleDenominator: 2, standardScaleType: 17 });
    d.lay.limitsMax = { x: 840, y: 594 };
    expect(previousSettings(d.st)).toBeUndefined();
    const s = setupSettings(d.st);
    expect(s.scale).toBe('1:2');
    const [page] = await plotPages(d.app, d.st, s, PT_PER_MM);
    expect(read(page!).lines.map((l) => l.map((v) => Math.round(v * 50) / 50 + 0))).toEqual([[0, 0, 50, 0]]);
  });

  it('다른 탭에서 플롯한 값도 잇지 않는다', () => {
    const d = open({});
    keepSettings(d.st, setupSettings(d.st));
    expect(previousSettings(d.st)).toBeDefined();
    d.st.space = PAPER_SPACE;
    expect(previousSettings(d.st)).toBeUndefined();
  });
});

describe('759차 거꾸로(180°) 놓은 배치', () => {
  const layouts = { what: 'layouts', paper: 'A3', landscape: true, scale: '1:1', plotStyle: 'color', lineweights: true, format: 'pdf', margin: 5 } as const;
  const box = (rotation: number) => open({ model: [line(1000, 500, 1500, 500)], paper: [vport(), line(10, 20, 110, 20)], layout: { rotation, ...(rotation & 1 && { paperWidth: 297, paperHeight: 420 }) } });
  // 바로 놓으면 (10, 20)~(110, 20). 뷰포트(1:50)의 선은 (200, 150)~(210, 150), 자르기는 (100, 100)에서 200 × 100
  const right = [[10, 20, 110, 20], [200, 150, 210, 150]];
  const turned = right.map(([a, b, c, d]) => [420 - a!, 297 - b!, 420 - c!, 297 - d!]);

  it.each([[0, right, [100, 100, 200, 100]], [2, turned, [120, 97, 200, 100]], [1, right, [100, 100, 200, 100]], [3, turned, [120, 97, 200, 100]]] as const)('DXF 73 = %s: 게시 · PDF 변환이 PLOT 상자와 같은 자리에', async (rotation, want, clip) => {
    const d = box(rotation);
    const pages = [await sheet(d), read((await plotPages(d.app, d.st, { ...layouts }, PT_PER_MM))[0]!), await dialog(d, false)];
    for (const r of pages) {
      expect(r.size).toEqual([420, 297]);
      want.forEach((w, i) => near(r.lines.find((l) => Math.abs(l[0]! - w[0]!) < 0.02 && Math.abs(l[1]! - w[1]!) < 0.02) ?? r.lines[i]!, [...w]));
      expect(r.clips.some((c) => c.every((v, i) => Math.abs(v - clip[i]!) < 0.02)), JSON.stringify(r.clips)).toBe(true);
    }
  });

  it('앞에서 거꾸로 플롯했어도 게시는 배치마다의 페이지 설정대로', async () => {
    for (const [rotation, want] of [[0, right], [2, turned]] as const) {
      const d = box(rotation);
      const r = read((await plotPages(d.app, d.st, { ...layouts, upsideDown: true }, PT_PER_MM))[0]!);
      expect(r.lines.some((l) => l.every((v, i) => Math.abs(v - want[0]![i]!) < 0.02)), `${rotation}`).toBe(true);
    }
  });

  it('여백 [왼쪽 1, 아래 2, 오른쪽 3, 위 4]: 90°면 배치의 왼쪽 아래가 용지의 왼쪽 위(PLOTROTMODE 도움말)라 왼쪽이 4, 180°는 3, 270°는 2', () => {
    expect([0, 1, 2, 3].map((r) => turnedMargins([1, 2, 3, 4], r))).toEqual([[1, 2, 3, 4], [4, 1, 2, 3], [3, 4, 1, 2], [2, 3, 4, 1]]);
  });
});
