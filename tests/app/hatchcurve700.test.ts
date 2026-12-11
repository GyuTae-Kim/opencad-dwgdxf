// @vitest-environment jsdom
/**
 * 700차: 타원·스플라인 모서리가 섞인 비연관 해치 모서리 경로의 꼭짓점 그립 — 685차 결정 거리 ⑧ 마무리(699차 남은 것 ⓐ), 리드가 정함.
 * 결정(12-11 — 원칙: 그 모서리는 끝점 꼭짓점 그립만 — 모양을 바꾸는 변 그립 0)(699차 — AutoCAD 해치 스플라인 경계 그립 문장 없음).
 * - 전에는 그런 경로의 꼭짓점 그립이 선 모서리 시작점에만 있었고(타원·스플라인 모서리 시작점 그립 없음, 그립 id 차례 = 선 모서리 차례),
 *   앞 모서리가 타원·스플라인인 꼭짓점을 끌면 그 모서리 끝이 따라오지 않아 해치 고리가 끊겼다(603차가 원호에서 고친 꼴).
 * - 이제 이어진 경로는 모서리마다 시작점이 꼭짓점 그립(모서리 차례 — 699차 원호 경로와 같은 차례)이고, 끌면 그 이음점을 끝으로 가진 두 모서리의
 *   그 끝만 옮긴다: 선 = 끝점, 원호 = 볼록도 그대로(603차), 스플라인 = 끝 조정점·맞춤점만(스플라인 객체·STRETCH와 같은 셈), 타원 = 현 두 끝에
 *   맞춘 닮음(축비·각 그대로 — 원호 볼록도 그대로와 같은 꼴). 변 가운데 그립·그립 메뉴는 없음(결정대로).
 * - 세는 길: 699차 hatcharc699 틀(진짜 App) + 644차 lockanno644의 끌기(핫 그립 + GRIPEDIT + 점 입력). 채움은 조회 면적 `hatchArea`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, HatchEdge, HatchEllipseEdge, HatchEntity, HatchPath, HatchSplineEdge, Vec2 } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { registerModifyCommands } from '../../src/app/modify';
import { registerGripMenu } from '../../src/app/gripmenu';
import { hatchArea } from '../../src/app/inquiry';
import { hatchEdges, packEdges } from '../../src/core/hatchedges';
import { pack3 } from '../../src/core/flat3';
import { fitPointsCurve } from '../../src/geom/curves';
import { hatchEdgePiece } from '../../src/edit/geom/bpoly';
import { pieceAt } from '../../src/edit/geom/curve';
import { gripPoints } from '../../src/edit/geom/grips';
import { writeDwg } from '../../src/io/dwg';
import { writeDxf } from '../../src/io/dxf/writer';
import { readCadFile } from '../../src/io/index';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => document.body.replaceChildren());

const L = (a: Vec2, b: Vec2): HatchEdge => ({ type: 'line', start: { x: a.x, y: a.y }, end: { x: b.x, y: b.y } });
/** 중심 (10,5)·장축 (0,5)·축비 0.6의 오른쪽 반 타원 — (10,0)→(13,5)→(10,10)(699차 hatcharc699 ell과 같음) */
const ELL = (): HatchEllipseEdge => ({ type: 'ellipse', center: { x: 10, y: 5 }, majorAxis: { x: 0, y: 5 }, ratio: 0.6, startAngle: Math.PI, endAngle: 2 * Math.PI, ccw: true });
/** 끝이 (10,0)·(10,10)인 3차 스플라인(조정점만 — 끝 조정점이 곡선 끝) */
const SPL = (): HatchSplineEdge => ({
  type: 'spline',
  degree: 3,
  rational: false,
  periodic: false,
  knots: [0, 0, 0, 0, 1, 1, 1, 1],
  controlPoints: [
    { x: 10, y: 0 },
    { x: 14, y: 3 },
    { x: 14, y: 7 },
    { x: 10, y: 10 },
  ],
});
/** 맞춤점 (10,0)·(13,5)·(10,10)을 지나는 스플라인(조정점·매듭은 앱의 맞춤점 보간 그대로) */
function SPLFIT(): HatchSplineEdge {
  const fit = [
    { x: 10, y: 0 },
    { x: 13, y: 5 },
    { x: 10, y: 10 },
  ];
  const s = fitPointsCurve({ fitVerts: pack3(fit.map((q) => ({ ...q, z: 0 }))), flags: 0 });
  return { type: 'spline', degree: s.degree, rational: false, periodic: false, knots: s.knots, controlPoints: s.ctrl.map((q) => ({ x: q.x, y: q.y })), fitPoints: fit };
}

/**
 * ell·spl·splFit = 반시계 선·곡선·선·선((0,0)→(10,0)→곡선→(10,10)→(0,10)), gap = ell의 둘째 선이 (10,10)이 아닌 (10,11)에서 시작(끊긴 경로),
 * full = 한 바퀴 타원 모서리 하나
 */
type Kind = 'ell' | 'spl' | 'splFit' | 'gap' | 'full';

function pathOf(kind: Kind): HatchPath {
  if (kind === 'full') return { flags: 1, edgeData: packEdges([{ ...ELL(), startAngle: 0, endAngle: 2 * Math.PI }]) };
  const mid = kind === 'spl' ? SPL() : kind === 'splFit' ? SPLFIT() : ELL();
  const a = kind === 'gap' ? { x: 10, y: 11 } : { x: 10, y: 10 };
  return { flags: 1, edgeData: packEdges([L({ x: 0, y: 0 }, { x: 10, y: 0 }), mid, L(a, { x: 0, y: 10 }), L({ x: 0, y: 10 }, { x: 0, y: 0 })]) };
}

/** 모형 공간에 해치 하나(SOLID) */
function scene(kind: Kind, associative = false): { h: RealApp; hd: string } {
  const h = makeApp();
  registerModifyCommands(h.app);
  registerGripMenu(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  const e = {
    type: 'HATCH',
    ...entityDefaults(),
    handle: h.st.session.newHandle(),
    owner: h.doc.blocks.get(MODEL_SPACE)!.recordHandle,
    patternName: 'SOLID',
    solid: true,
    associative,
    hatchStyle: 0,
    patternType: 1,
    patternAngle: 0,
    patternScale: 1,
    patternDouble: false,
    elevation: 0,
    paths: [pathOf(kind)],
    patternLines: [],
    pixelSize: 0,
    seedPoints: [],
  } as HatchEntity;
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
  return { h, hd: e.handle };
}

const hatchOf = (doc: CadDocument, hd: string) => doc.entityIndex.get(hd) as HatchEntity;

const near = (p: Vec2, q: Vec2, eps = 1e-9) => Math.hypot(p.x - q.x, p.y - q.y) < eps;

/** 모서리가 나아가는 방향의 두 끝(앱의 조각 셈 — 타원 ccw·스플라인 정의역) */
function ends(ed: HatchEdge): [Vec2, Vec2] {
  const pc = hatchEdgePiece(ed);
  if (!pc) throw new Error('조각 없음');
  return [pieceAt(pc, 0), pieceAt(pc, 1)];
}

/** 모서리 경로 글 — 모서리마다 종류(선은 빈칸)와 나아가는 시작점, 모서리 끝 = 다음 시작(고리가 닫혔는지)도 본다 */
function ring(e: HatchEntity): string {
  const p = e.paths[0]!;
  expect(p.polyline, '모서리 경로 그대로').toBeUndefined();
  const edges = hatchEdges(p);
  edges.forEach((ed, i) => {
    const nx = edges[(i + 1) % edges.length]!;
    expect(near(ends(ed)[1], ends(nx)[0], 1e-6), `모서리 ${i} 끝 ↔ ${(i + 1) % edges.length} 시작`).toBe(true);
  });
  const f = (v: number) => +v.toFixed(6);
  return edges
    .map((ed) => {
      const s = ends(ed)[0];
      return `${ed.type === 'line' ? '' : ed.type === 'ellipse' ? 'ell' : ed.type === 'spline' ? 'spl' : 'arc'}${f(s.x)},${f(s.y)}`;
    })
    .join(' ');
}

/** 그 그립의 다기능 그립 메뉴 항목(App.gripMenuProviders 'grip-options'). 없으면 null */
function menu(h: RealApp, hd: string, id: string) {
  const e = hatchOf(h.doc, hd);
  const g = gripPoints(e, h.doc).find((q) => q.id === id);
  expect(g, `그립 ${id}`).toBeTruthy();
  h.st.selection.add(hd);
  const prov = h.app.gripMenuProviders.find((p) => p.name === 'grip-options');
  expect(prov, '그립 메뉴 고리').toBeTruthy();
  return prov!.items({ handle: hd, id, point: { x: g!.point.x, y: g!.point.y } }, e, h.st);
}

/** 앱처럼: 고른 해치의 그 점 그립을 핫 그립으로 GRIPEDIT 신축 — to를 친다(lockanno644 틀) */
async function drag(h: RealApp, hd: string, at: Vec2, to: Vec2) {
  h.st.selection.add(hd);
  const items = gripPoints(hatchOf(h.doc, hd), h.doc)
    .filter((g) => near(g.point, at))
    .map((g) => ({ handle: hd, id: g.id, point: { x: g.point.x, y: g.point.y } }));
  expect(items.length, `${at.x},${at.y} 그립`).toBe(1);
  (h.app as unknown as { hotGrip: unknown }).hotGrip = { point: at, items };
  void h.app.run('GRIPEDIT');
  await settle();
  expect(!!h.app.pendingInput, '점 물음').toBe(true);
  h.app.submitInput(`${to.x},${to.y}`);
  await settle();
  expect(!!h.app.pendingInput, '명령 끝').toBe(false);
}

const IDS = ['center', 'p0.0', 'p0.1', 'p0.2', 'p0.3'];
const HALF_ELL = 7.5 * Math.PI;
const START_ELL = '0,0 ell10,0 10,10 0,10';
const START_SPL = '0,0 spl10,0 10,10 0,10';

describe('700차: 타원·스플라인 모서리가 섞인 비연관 해치 모서리 경로 — 끝점 꼭짓점 그립(결정 12-11)', () => {
  it('타원 경로 그립 목록 — 모서리마다 꼭짓점 그립(타원 시작 (10,0) 포함), 변 가운데 그립 없음', () => {
    const { h, hd } = scene('ell');
    expect(hatchArea(hatchOf(h.doc, hd))).toBeCloseTo(100 + HALF_ELL, 1);
    const gs = gripPoints(hatchOf(h.doc, hd), h.doc);
    expect(gs.map((g) => g.id)).toEqual(IDS);
    expect(gs.slice(1).map((g) => [g.point.x, g.point.y, g.kind])).toEqual([
      [0, 0, 'vertex'],
      [10, 0, 'vertex'],
      [10, 10, 'vertex'],
      [0, 10, 'vertex'],
    ]);
  });

  it('타원 시작 꼭짓점 (10,0) → (12,0): 앞 선 끝·타원 시작이 함께(축비·각 그대로, 현에 맞춘 닮음), 면적 110 + 7.8π, 명령 취소 한 번', async () => {
    const { h, hd } = scene('ell');
    await drag(h, hd, { x: 10, y: 0 }, { x: 12, y: 0 });
    const e = hatchOf(h.doc, hd);
    expect(ring(e)).toBe('0,0 ell12,0 10,10 0,10');
    expect(e.associative).toBe(false);
    const el = hatchEdges(e.paths[0]!)[1] as HatchEllipseEdge;
    expect([el.ratio, el.startAngle, el.endAngle, el.ccw]).toEqual([0.6, Math.PI, 2 * Math.PI, true]);
    // 현 10 → √104: 장축 길이 5·√1.04
    expect(Math.hypot(el.majorAxis.x, el.majorAxis.y)).toBeCloseTo(5 * Math.sqrt(1.04), 9);
    expect(hatchArea(e)).toBeCloseTo(110 + 7.8 * Math.PI, 1);
    h.st.session.undo();
    expect(ring(hatchOf(h.doc, hd))).toBe(START_ELL);
  });

  it('타원 끝 = 선 시작 꼭짓점 (10,10) → (10,12): 타원 끝이 따라와 고리가 닫힘, 면적 110 + 10.8π', async () => {
    const { h, hd } = scene('ell');
    await drag(h, hd, { x: 10, y: 10 }, { x: 10, y: 12 });
    const e = hatchOf(h.doc, hd);
    expect(ring(e)).toBe('0,0 ell10,0 10,12 0,10');
    const el = hatchEdges(e.paths[0]!)[1] as HatchEllipseEdge;
    expect(el.ratio).toBe(0.6);
    expect(hatchArea(e)).toBeCloseTo(110 + 10.8 * Math.PI, 1);
  });

  it('스플라인 경로 — 그립 목록 모서리마다, (10,10) → (10,12): 끝 조정점만 옮겨 고리가 닫힘', async () => {
    const { h, hd } = scene('spl');
    expect(gripPoints(hatchOf(h.doc, hd), h.doc).map((g) => g.id)).toEqual(IDS);
    await drag(h, hd, { x: 10, y: 10 }, { x: 10, y: 12 });
    const e = hatchOf(h.doc, hd);
    expect(ring(e)).toBe('0,0 spl10,0 10,12 0,10');
    const sp = hatchEdges(e.paths[0]!)[1] as HatchSplineEdge;
    expect(sp.controlPoints).toEqual([
      { x: 10, y: 0 },
      { x: 14, y: 3 },
      { x: 14, y: 7 },
      { x: 10, y: 12 },
    ]);
    h.st.session.undo();
    expect(ring(hatchOf(h.doc, hd))).toBe(START_SPL);
  });

  it('맞춤점 스플라인 — (10,0) → (10,-2): 첫 맞춤점만 옮기고 다시 맞춤(가운데 맞춤점 (13,5) 그대로), 고리가 닫힘', async () => {
    const { h, hd } = scene('splFit');
    await drag(h, hd, { x: 10, y: 0 }, { x: 10, y: -2 });
    const e = hatchOf(h.doc, hd);
    expect(ring(e)).toBe('0,0 spl10,-2 10,10 0,10');
    const sp = hatchEdges(e.paths[0]!)[1] as HatchSplineEdge;
    expect(sp.fitPoints).toEqual([
      { x: 10, y: -2 },
      { x: 13, y: 5 },
      { x: 10, y: 10 },
    ]);
  });

  it('타원 꼭짓점 끌기 뒤 DXF·DWG(AC1015·AC1032) 저장 왕복: 모서리 경로·면적 그대로', async () => {
    const { h, hd } = scene('ell');
    await drag(h, hd, { x: 10, y: 0 }, { x: 12, y: 0 });
    for (const fmt of ['DXF', 'AC1015', 'AC1032'] as const) {
      const bytes = fmt === 'DXF' ? writeDxf(h.doc).data : writeDwg(h.doc, { version: fmt }).data;
      const back = readCadFile(bytes, fmt === 'DXF' ? 'hatch700.dxf' : 'hatch700.dwg');
      const e = back.blocks.get(MODEL_SPACE)!.entities.find((x) => x.type === 'HATCH') as HatchEntity | undefined;
      expect(e, `${fmt} 해치`).toBeTruthy();
      expect(ring(e!), `${fmt} 모서리`).toBe('0,0 ell12,0 10,10 0,10');
      expect(hatchArea(e!), `${fmt} 면적`).toBeCloseTo(110 + 7.8 * Math.PI, 1);
    }
  });
});

describe('700차: 대조(고치기 전에도 같음)', () => {
  it('타원 경로 꼭짓점 그립 메뉴 없음(끌기만 — 결정: 변 그립·정점 추가·제거 0)', () => {
    const { h, hd } = scene('ell');
    expect(menu(h, hd, 'p0.1')).toBeNull();
    expect(gripPoints(hatchOf(h.doc, hd), h.doc).some((g) => g.id[0] === 'm')).toBe(false);
  });

  it('끊긴 경로(699차 남은 것 ⓑ — 그대로): 선 시작점 꼭짓점 그립만', () => {
    const { h, hd } = scene('gap');
    const gs = gripPoints(hatchOf(h.doc, hd), h.doc);
    expect(gs.map((g) => g.id)).toEqual(['center', 'p0.0', 'p0.1', 'p0.2']);
    expect(gs.slice(1).map((g) => [g.point.x, g.point.y])).toEqual([
      [0, 0],
      [10, 11],
      [0, 10],
    ]);
  });

  it('한 바퀴 타원 모서리 하나(그대로): 꼭짓점 그립 없음', () => {
    const { h, hd } = scene('full');
    expect(gripPoints(hatchOf(h.doc, hd), h.doc).map((g) => g.id)).toEqual([]);
  });

  it('연관 해치 — 중심 그립 하나뿐', () => {
    const { h, hd } = scene('ell', true);
    expect(gripPoints(hatchOf(h.doc, hd), h.doc).map((g) => g.id)).toEqual(['center']);
  });
});
