/**
 * 597차: 늘이기(STRETCH)가 해치 경계의 스플라인 조각을 스플라인 객체와 다르게 다루던 꼴(596차 원호 조각 꼴을 넓힘).
 * - 같은 명령의 스플라인 객체(edit/geom/stretch.ts stretchSpline): 걸침 영역 안에 맞춤점이 하나라도 들면 맞춤점을 옮기고
 *   조정점·매듭·차수를 맞춤점에서 다시 구한다(fitPointsCurve — 「그리는 쪽과 같은 보간」). 맞춤점이 안 들고 조정점만 들면
 *   안의 조정점을 옮기고 맞춤 자료를 버린다. 잡는 점 = 조정점 + 맞춤점.
 * - 해치(stretchHatch)는 스플라인 조각의 조정점·맞춤점을 저마다 영역 안이면 따로 옮기고(조정점을 다시 구하지 않음), 잡는 점은
 *   맞춤점이 있으면 맞춤점뿐이었다. 그리기(render/build.ts SPLINE·render/hatch.ts 스플라인 조각)는 둘 다 조정점이 둘 이상이면
 *   조정점으로 그리므로, 맞춤점 스플라인 경계를 해치와 함께 늘이면 경계 객체는 옮긴 맞춤점을 지나는 곡선이 되고 해치 채움은
 *   옛 조정점 곡선에 남아 경계에서 떨어졌다(창에 조정점만 들면 해치는 아예 그대로).
 * - 그림과 견줌: 늘인 뒤 해치 스플라인 조각과 늘인 경계 스플라인 객체를 그리기와 같은 길(조정점이 둘 이상이면 조정점 → nurbsPoints)로
 *   점을 뽑아 견준다.
 * - 세는 길: 596차 시험(app/hatcharcstretch596) 틀 — 명령 하네스에 진짜 STRETCH 명령(app/modify.ts)을 등록하고 걸침 고르기만 바꿔 끼움.
 */
import { describe, expect, it } from 'vitest';
import type { HatchEdge, HatchEntity, HatchSplineEdge, LineEntity, SplineEntity, Vec2, Vec3 } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { registerModifyCommands } from '../../src/app/modify';
import { hatchEdges, packEdges } from '../../src/core/hatchedges';
import { pack3, splineCtrl, unpack3 } from '../../src/core/flat3';
import { fitPointsCurve, nurbsPoints } from '../../src/geom/curves';
import { makeHarness } from '../cmds2/harness';

const P = (x: number, y: number, z = 0): Vec3 => ({ x, y, z });
/** 점 뽑기 공차(그리기 공차 꼴 — 두 곡선에 같은 값) */
const TOL = 0.01;

/** 명령 하네스 + 걸침 고르기(모형 공간 객체 전부 — 늘일지는 stretch가 영역으로 판단, 165·596차 틀) */
function harness() {
  const h = makeHarness();
  registerModifyCommands(h.app);
  const pk = h.app.picker() as unknown as Record<string, unknown>;
  pk.select = () => h.doc.blocks.get(MODEL_SPACE)!.entities.map((e) => e.handle);
  pk.selectPolygon = () => [];
  pk.selectFence = () => [];
  return h;
}

/** 맞춤점 다섯을 지나는 열린 3차 스플라인(AutoCAD가 저장하는 꼴 — 맞춤점과 그 조정점·매듭을 함께) */
const FIT: Vec2[] = [
  { x: 10, y: 0 },
  { x: 12.5, y: 2.5 },
  { x: 13.5, y: 5 },
  { x: 12.5, y: 7.5 },
  { x: 10, y: 10 },
];
/** 70 = 8(평면) — 매듭 매개변수 비트 없음(AutoCAD 기본 현 길이) */
const FLAGS = 8;
const CURVE = fitPointsCurve({ fitVerts: pack3(FIT.map((q) => P(q.x, q.y))), flags: FLAGS });

/**
 * 닫힌 영역 (0,0)→(10,0) → 스플라인(10,0)~(10,10) → (0,10) → (0,0)과 SOLID 해치 H1(경계 조각 넷).
 * withFit: 스플라인 객체·해치 조각에 맞춤점도 둠(거짓이면 조정점만). assoc: 연관 해치(경계 객체 반응자·출처)
 */
function scene(withFit: boolean, assoc: boolean) {
  const h = harness();
  const reactors = assoc ? { reactors: ['H1'] } : {};
  const line = (handle: string, a: Vec2, b: Vec2): LineEntity => ({ ...entityDefaults(), type: 'LINE', handle, start: P(a.x, a.y), end: P(b.x, b.y), ...reactors });
  h.add(line('L1', { x: 0, y: 0 }, { x: 10, y: 0 }));
  h.add({
    ...entityDefaults(),
    type: 'SPLINE',
    handle: 'S1',
    flags: FLAGS,
    degree: CURVE.degree,
    knots: [...CURVE.knots],
    controlVerts: pack3(CURVE.ctrl),
    fitVerts: withFit ? pack3(FIT.map((q) => P(q.x, q.y))) : new Float64Array(0),
    knotTolerance: 1e-10,
    controlTolerance: 1e-10,
    fitTolerance: 0,
    ...reactors,
  } as SplineEntity);
  h.add(line('L2', { x: 10, y: 10 }, { x: 0, y: 10 }));
  h.add(line('L3', { x: 0, y: 10 }, { x: 0, y: 0 }));
  const sp: HatchSplineEdge = {
    type: 'spline',
    degree: CURVE.degree,
    rational: false,
    periodic: false,
    knots: [...CURVE.knots],
    controlPoints: CURVE.ctrl.map((q) => ({ x: q.x, y: q.y })),
    ...(withFit ? { fitPoints: FIT.map((q) => ({ ...q })) } : {}),
  };
  const edges: HatchEdge[] = [
    { type: 'line', start: { x: 0, y: 0 }, end: { x: 10, y: 0 } },
    sp,
    { type: 'line', start: { x: 10, y: 10 }, end: { x: 0, y: 10 } },
    { type: 'line', start: { x: 0, y: 10 }, end: { x: 0, y: 0 } },
  ];
  h.add({
    type: 'HATCH',
    ...entityDefaults(),
    handle: 'H1',
    patternName: 'SOLID',
    solid: true,
    associative: assoc,
    hatchStyle: 0,
    patternType: 1,
    patternAngle: 0,
    patternScale: 1,
    patternDouble: false,
    elevation: 0,
    paths: [{ flags: 1, edgeData: packEdges(edges), ...(assoc ? { sources: ['L1', 'S1', 'L2', 'L3'] } : {}) }],
    patternLines: [],
    pixelSize: 0,
    seedPoints: [],
  } as HatchEntity);
  return h;
}

/** 스플라인 객체 그림 점(render/build.ts SPLINE 꼴 — 조정점이 둘 이상이면 조정점, 아니면 맞춤점 곡선) */
function drawnSpline(e: SplineEntity): number[] {
  let ctrl = splineCtrl(e);
  let knots = e.knots;
  let degree = e.degree;
  let w = e.weights;
  if (ctrl.length < 2) {
    const s = fitPointsCurve(e);
    ctrl = s.ctrl;
    knots = s.knots;
    degree = s.degree;
    w = undefined;
  }
  return nurbsPoints(degree, knots, ctrl, w, TOL);
}

/** 해치 스플라인 조각 그림 점(render/hatch.ts 스플라인 꼴 — 조정점이 둘 이상) */
function drawnEdge(ed: HatchSplineEdge): number[] {
  expect(ed.controlPoints.length, '해치 조각 조정점 수').toBeGreaterThanOrEqual(2);
  return nurbsPoints(ed.degree, ed.knots, ed.controlPoints.map((q) => P(q.x, q.y)), ed.rational ? ed.weights : undefined, TOL);
}

function hatchSpline(h: ReturnType<typeof scene>): HatchSplineEdge {
  const hh = h.doc.entityIndex.get('H1') as HatchEntity;
  const ed = hatchEdges(hh.paths[0]!)[1]!;
  expect(ed.type).toBe('spline');
  return ed as HatchSplineEdge;
}

/** 해치 스플라인 조각이 늘인 경계 스플라인 객체와 같은 그림인지(뽑은 점 수·가장 먼 차이) */
function sameDrawn(h: ReturnType<typeof scene>) {
  const want = drawnSpline(h.doc.entityIndex.get('S1') as SplineEntity);
  const got = drawnEdge(hatchSpline(h));
  expect(got.length, '뽑은 점 수(좌표 셋씩)').toBe(want.length);
  let worst = 0;
  for (let i = 0; i < got.length; i++) worst = Math.max(worst, Math.abs(got[i]! - want[i]!));
  expect(worst, '해치 조각 ↔ 경계 스플라인 가장 먼 차이').toBeLessThan(1e-9);
}

/** 맞춤점 (13.5,5)만 드는 띠 창 — 첫 구석은 범위 상자 밖(하네스는 상자 안 점을 객체 찍기로 읽는다) */
const FIT_WINDOW = ['25,5.4', '13.2,4.6'];

/** 조정점 1(첫 맞춤점과 둘째 맞춤점 사이 — 곡선 밖)만 드는 띠 창. 맞춤점·선 끝점은 안 듦 */
function ctrlWindow(): string[] {
  const c = CURVE.ctrl[1]!;
  const s = 0.2;
  const lo = { x: c.x - s, y: c.y - s };
  const hi = { x: 25, y: c.y + s };
  const In = (q: Vec2) => q.x >= lo.x && q.x <= hi.x && q.y >= lo.y && q.y <= hi.y;
  expect(FIT.filter(In), '창 안 맞춤점').toHaveLength(0);
  expect(CURVE.ctrl.filter(In).length, '창 안 조정점').toBeGreaterThan(0);
  return [`${hi.x},${hi.y}`, `${lo.x},${lo.y}`];
}

describe('597차: 늘이기 — 해치 경계 스플라인 조각이 스플라인 객체와 같은 규칙(맞춤점이면 다시 구함·잡는 점)', () => {
  it('맞춤점 스플라인, 맞춤점 하나가 창 안(연관 해치): 해치 조각이 경계 스플라인처럼 맞춤점에서 다시 지어짐', async () => {
    const h = scene(true, true);
    await h.run('STRETCH', [...FIT_WINDOW, '', '0,0', '5,0']);
    const fit = unpack3((h.doc.entityIndex.get('S1') as SplineEntity).fitVerts);
    expect(fit[2]!.x, '경계 스플라인 맞춤점 2가 옮음').toBeCloseTo(18.5, 9);
    sameDrawn(h);
  });

  it('맞춤점 스플라인, 맞춤점 하나가 창 안(연관 아닌 해치): 같음', async () => {
    const h = scene(true, false);
    await h.run('STRETCH', [...FIT_WINDOW, '', '0,0', '5,0']);
    const fit = unpack3((h.doc.entityIndex.get('S1') as SplineEntity).fitVerts);
    expect(fit[2]!.x, '경계 스플라인 맞춤점 2가 옮음').toBeCloseTo(18.5, 9);
    sameDrawn(h);
  });

  it('맞춤점 스플라인, 조정점만 창 안(맞춤점 밖, 연관 아닌 해치): 해치 조각도 그 조정점을 옮기고 맞춤 자료를 버림', async () => {
    const h = scene(true, false);
    await h.run('STRETCH', [...ctrlWindow(), '', '0,0', '5,0']);
    const s = h.doc.entityIndex.get('S1') as SplineEntity;
    expect(splineCtrl(s)[1]!.x, '경계 스플라인 조정점 1이 옮음').toBeCloseTo(CURVE.ctrl[1]!.x + 5, 9);
    expect(s.fitVerts.length, '경계 스플라인 맞춤 자료 버림').toBe(0);
    sameDrawn(h);
    expect(hatchSpline(h).fitPoints ?? [], '해치 조각 맞춤 자료').toHaveLength(0);
  });

  it('대조 — 조정점만 가진 스플라인(맞춤점 없음), 같은 창: 전과 같이 안의 조정점만 옮김', async () => {
    const h = scene(false, false);
    await h.run('STRETCH', [...ctrlWindow(), '', '0,0', '5,0']);
    expect(splineCtrl(h.doc.entityIndex.get('S1') as SplineEntity)[1]!.x, '경계 스플라인 조정점 1이 옮음').toBeCloseTo(CURVE.ctrl[1]!.x + 5, 9);
    sameDrawn(h);
  });
});
