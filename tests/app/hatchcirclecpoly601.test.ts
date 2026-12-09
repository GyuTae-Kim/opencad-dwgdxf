/**
 * 601차: 늘이기(STRETCH)의 오목한 걸침 폴리곤(CP)이 원(CIRCLE) 객체에서 지은 해치 경로의 꼭짓점 둘은 담고 원 중심은 안 담으면
 * 원은 그대로인데 해치는 통째 옮던 꼴.
 * - 점 찍어 지은 해치(edit/hatch/boundary.ts detectBoundary → loopToPath)는 원 한 바퀴를 반원 볼록 조각 둘의 폴리선 경로
 *   (꼭짓점 둘은 지름 양 끝, 출처 sources에 원 핸들)로 짓는다.
 * - 같은 명령의 원 객체(edit/geom/stretch.ts keyPoints CIRCLE 갈래)는 중심이 영역 안일 때만 통째 옮긴다.
 * - 해치의 잡는 점(keyPoints HATCH 갈래 → hatchPoints)은 그 경로의 꼭짓점 둘이라, 꼭짓점 둘이 다 든 영역이면 stretchOne이 해치를
 *   통째 옮겼다(599차 원 출처 규칙 — stretchHatch, 중심이 안일 때만 통째 — 는 일부만 든 때에만 닿음). 볼록한 창은 지름 양 끝을
 *   담으면 가운데 중심도 담아 안 생기고, 오목한 걸침 폴리곤에서만 생긴다.
 * - 그림과 견줌: 늘인 뒤 해치 원 경로의 볼록 조각마다 호(bulgeArc — 볼록도 그리기 꼴)의 중심·반지름이 같은 STRETCH 뒤 원 객체와
 *   같은지, 휜 각 합이 한 바퀴인지. 사각 폴리선 안 원 구멍(섬) 해치는 사각 경로가 폴리선 객체와 같은지도.
 * - 대조: CP가 중심까지 담음(둘 다 통째)·꼭짓점 하나만(599 규칙 — 둘 다 그대로)·LWPOLYLINE 고리 출처(폴리선 규칙 — 둘 다 통째)·
 *   출처 없는 해치(어느 객체에서 왔는지 몰라 옛 규칙 — 꼭짓점이 다 들면 통째).
 * - 세는 길: 599차 시험(hatchcirclestretch599) 틀 — 명령 하네스에 진짜 STRETCH 명령을 등록하고 고르기만 바꿔 끼움
 *   (걸침 폴리곤도 모형 공간 전부 — 늘일지는 stretch가 영역으로 판단). CP 점은 받을 때마다 새 변·닫는 변이 엇갈리면 버려지므로
 *   (app/selmethod.ts — edit/geom/selpoly.ts polygonWouldCross) 첫 점이 오목 꼭짓점인 별 꼴로 준다. 늘인 연관 해치는 출처를
 *   잃으므로(596차 결정 거리) 경로는 늘이기 전에 찾은 차례 번호로 본다.
 */
import { describe, expect, it } from 'vitest';
import type { CircleEntity, HatchEntity, LwPolylineEntity, Vec2 } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { registerModifyCommands } from '../../src/app/modify';
import { bulgeVertices, packBulge } from '../../src/core/lwpoly';
import { bulgeArc } from '../../src/geom/curves';
import { detectBoundary } from '../../src/edit/hatch/boundary';
import { pointInPolygon, polygonWouldCross } from '../../src/edit/geom/selpoly';
import { makeHarness } from '../cmds2/harness';

const P = (x: number, y: number, z = 0) => ({ x, y, z });

/** 명령 하네스 + 고르기(걸침 윈도우·걸침 폴리곤 모두 모형 공간 객체 전부) */
function harness() {
  const h = makeHarness();
  registerModifyCommands(h.app);
  const pk = h.app.picker() as unknown as Record<string, unknown>;
  const all = () => h.doc.blocks.get(MODEL_SPACE)!.entities.map((e) => e.handle);
  pk.select = all;
  pk.selectPolygon = all;
  pk.selectFence = () => [];
  return h;
}

type H = ReturnType<typeof harness>;

const hatch = (paths: HatchEntity['paths'], associative: boolean): HatchEntity =>
  ({
    type: 'HATCH',
    ...entityDefaults(),
    handle: 'H1',
    patternName: 'SOLID',
    solid: true,
    associative,
    hatchStyle: 0,
    patternType: 1,
    patternAngle: 0,
    patternScale: 1,
    patternDouble: false,
    elevation: 0,
    paths,
    patternLines: [],
    pixelSize: 0,
    seedPoints: [],
  }) as HatchEntity;

const lwRing = (handle: string, verts: { x: number; y: number; bulge: number }[]): LwPolylineEntity =>
  ({
    ...entityDefaults(),
    type: 'LWPOLYLINE',
    handle,
    verts: packBulge(verts),
    closed: true,
    plinegen: false,
    constantWidth: 0,
    elevation: 0,
    reactors: ['H1'],
  }) as LwPolylineEntity;

const circleOf = (assoc: boolean): CircleEntity =>
  ({ ...entityDefaults(), type: 'CIRCLE', handle: 'C1', center: P(0, 0), radius: 5, ...(assoc ? { reactors: ['H1'] } : {}) }) as CircleEntity;

/** 원 C1(중심 (0,0)·반지름 5)과 그 안을 점 찍어 채운 해치 H1(진짜 점 찍기 경로 — 반원 볼록 조각 둘) */
function circleScene(opt: { noSources?: boolean } = {}) {
  const h = harness();
  const c = circleOf(!opt.noSources);
  h.add(c);
  const found = detectBoundary(h.doc, [c], { x: 1, y: 1 });
  expect(found, '점 찍기 경계').not.toBeNull();
  const paths = found!.paths.map((p) => {
    const q = { ...p };
    if (opt.noSources) delete q.sources;
    return q;
  });
  h.add(hatch(paths, !opt.noSources));
  return h;
}

const SQUARE = [
  { x: -10, y: -10, bulge: 0 },
  { x: 10, y: -10, bulge: 0 },
  { x: 10, y: 10, bulge: 0 },
  { x: -10, y: 10, bulge: 0 },
];

/** 사각 폴리선 P1 (−10,−10)~(10,10) 안에 원 C1 구멍 — 둘 사이를 점 찍어 채운 해치 H1(섬 — 경로 둘) */
function islandScene() {
  const h = harness();
  const sq = lwRing('P1', SQUARE);
  const c = circleOf(true);
  h.add(sq);
  h.add(c);
  const found = detectBoundary(h.doc, [sq, c], { x: 7, y: 7 });
  expect(found, '점 찍기 경계').not.toBeNull();
  h.add(hatch(found!.paths, true));
  return h;
}

/** 오목한 걸침 폴리곤들(명령행 입력 꼴 — 첫 점은 오목 꼭짓점, 그 점에서 모든 꼭짓점이 보이는 별 꼴) */
const CP_TWO_VERTS = ['0,-1', '8,2', '8,-3', '-8,-3', '-8,2']; // (±5,0) 안 · 중심 (0,0)은 위 홈 안(밖)
const CP_WITH_CENTER = ['0,1', '8,2', '8,-3', '-8,-3', '-8,2']; // (±5,0)·(0,0) 모두 안(위 홈이 얕음)
const CP_ONE_VERT = ['3,0', '8,3', '6,0', '8,-3']; // 다트 꼴 — (5,0)만 안
const CP_ISLAND = ['0,-1', '2,12', '12,12', '12,-12', '-12,-12', '-12,12', '-2,12']; // 사각 네 구석·(±5,0) 안 · 중심은 위 홈 안(밖)

const polyOf = (pts: readonly string[]): Vec2[] =>
  pts.map((s) => {
    const [x, y] = s.split(',').map(Number);
    return { x: x!, y: y! };
  });

const stretchCP = (h: H, cp: readonly string[]) => h.run('STRETCH', ['CP', ...cp, '', '', '0,0', '3,0']);

const close = (p: Vec2, q: Vec2, what: string) => {
  expect(p.x, `${what} x`).toBeCloseTo(q.x, 9);
  expect(p.y, `${what} y`).toBeCloseTo(q.y, 9);
};

const hatchOf = (h: H) => h.doc.entityIndex.get('H1') as HatchEntity;
const circle = (h: H) => h.doc.entityIndex.get('C1') as CircleEntity;
const poly = (h: H) => bulgeVertices((h.doc.entityIndex.get('P1') as LwPolylineEntity).verts);

/** 출처 src에서 온 해치 경로의 차례 번호(늘이기 전에 찾는다 — 늘인 연관 해치는 출처를 잃음) */
function pathIndex(h: H, src: string) {
  const i = hatchOf(h).paths.findIndex((q) => q.sources?.includes(src));
  expect(i, `출처 ${src} 경로`).toBeGreaterThanOrEqual(0);
  return i;
}

/** 해치 경로 i의 꼭짓점(OCS = 평면) */
function pathVerts(h: H, i: number) {
  const p = hatchOf(h).paths[i];
  expect(p?.polyline, `경로 ${i}는 폴리선 경로`).toBeTruthy();
  return bulgeVertices(p!.polyline!.verts);
}

const hasVert = (vs: readonly Vec2[], q: Vec2) => vs.some((v) => Math.hypot(v.x - q.x, v.y - q.y) < 1e-9);

/** 해치 원 경로가 원(중심 c·반지름 r)과 같은 그림인지 — 볼록 조각마다 호의 중심·반지름, 휜 각 합 한 바퀴 */
function sameCircle(vs: readonly { x: number; y: number; bulge: number }[], c: Vec2, r: number) {
  expect(vs.length, '꼭짓점 수').toBeGreaterThanOrEqual(2);
  let sweep = 0;
  vs.forEach((a, i) => {
    const b = vs[(i + 1) % vs.length]!;
    expect(Math.abs(a.bulge), `조각 ${i}는 볼록 조각`).toBeGreaterThan(1e-9);
    const g = bulgeArc(a.x, a.y, b.x, b.y, a.bulge)!;
    expect(g, `조각 ${i} 호`).toBeTruthy();
    close({ x: g.cx, y: g.cy }, c, `조각 ${i} 중심`);
    expect(g.r, `조각 ${i} 반지름`).toBeCloseTo(r, 9);
    sweep += Math.abs(g.sweep);
  });
  expect(sweep, '휜 각 합 = 한 바퀴').toBeCloseTo(2 * Math.PI, 9);
}

/** 해치 경로 i가 폴리선 P1과 같은 그림인지(꼭짓점 차례 상관없이 같은 네 점, 볼록도 0) */
function sameSquare(h: H, i: number) {
  const hv = pathVerts(h, i);
  const pl = poly(h);
  expect(hv).toHaveLength(pl.length);
  for (const v of pl) expect(hasVert(hv, v), `폴리선 꼭짓점 (${v.x},${v.y})`).toBe(true);
  for (const v of hv) expect(Math.abs(v.bulge)).toBeLessThan(1e-12);
}

describe('601차: 늘이기 — 오목한 걸침 폴리곤이 원 출처 해치 경로의 꼭짓점 둘은 담고 중심은 안 담으면 해치도 원처럼 그대로', () => {
  it('자리 확인 — 경로 꼭짓점 (5,0)·(−5,0)(출처 C1), CP 점은 버려지지 않고, 꼭짓점·중심을 뜻한 대로 담음', () => {
    const h = circleScene();
    const vs = pathVerts(h, pathIndex(h, 'C1'));
    expect(vs).toHaveLength(2);
    expect(hasVert(vs, { x: 5, y: 0 })).toBe(true);
    expect(hasVert(vs, { x: -5, y: 0 })).toBe(true);
    sameCircle(vs, { x: 0, y: 0 }, 5);
    for (const cp of [CP_TWO_VERTS, CP_WITH_CENTER, CP_ONE_VERT, CP_ISLAND]) {
      const pg = polyOf(cp);
      pg.forEach((q, i) => expect(polygonWouldCross(pg.slice(0, i), q), `${cp.join(' ')} — 점 ${i}`).toBe(false));
    }
    const at = (cp: readonly string[]) => [pointInPolygon(5, 0, polyOf(cp)), pointInPolygon(-5, 0, polyOf(cp)), pointInPolygon(0, 0, polyOf(cp))];
    expect(at(CP_TWO_VERTS)).toEqual([true, true, false]);
    expect(at(CP_WITH_CENTER)).toEqual([true, true, true]);
    expect(at(CP_ONE_VERT)).toEqual([true, false, false]);
    expect(at(CP_ISLAND)).toEqual([true, true, false]);
    for (const v of SQUARE) expect(pointInPolygon(v.x, v.y, polyOf(CP_ISLAND)), `구석 (${v.x},${v.y})`).toBe(true);
    // 섬 해치는 경로 둘 — 사각(출처 P1)·원 구멍(출처 C1, 반원 볼록 조각 둘)
    const g = islandScene();
    expect(hatchOf(g).paths).toHaveLength(2);
    sameSquare(g, pathIndex(g, 'P1'));
    sameCircle(pathVerts(g, pathIndex(g, 'C1')), { x: 0, y: 0 }, 5);
  });

  it('오목 CP가 꼭짓점 둘만 담음(중심 밖): 원은 그대로 — 해치도 원 그대로', async () => {
    const h = circleScene();
    const ci = pathIndex(h, 'C1');
    await stretchCP(h, CP_TWO_VERTS);
    close(circle(h).center, { x: 0, y: 0 }, '원 중심(그대로)');
    sameCircle(pathVerts(h, ci), circle(h).center, circle(h).radius);
  });

  it('섬 — 오목 CP가 사각 네 구석과 원 꼭짓점 둘을 담고 중심은 안 담음: 사각은 통째·원은 그대로 — 해치 사각 경로는 사각, 원 구멍은 원 그대로', async () => {
    const h = islandScene();
    const pi = pathIndex(h, 'P1');
    const ci = pathIndex(h, 'C1');
    await stretchCP(h, CP_ISLAND);
    expect(hasVert(poly(h), { x: 13, y: 10 }), '폴리선 통째 이동').toBe(true);
    close(circle(h).center, { x: 0, y: 0 }, '원 중심(그대로)');
    sameSquare(h, pi);
    sameCircle(pathVerts(h, ci), circle(h).center, circle(h).radius);
  });

  it('대조 — 오목 CP가 중심까지 담음: 원·해치 모두 통째 이동(전과 같음)', async () => {
    const h = circleScene();
    const ci = pathIndex(h, 'C1');
    await stretchCP(h, CP_WITH_CENTER);
    close(circle(h).center, { x: 3, y: 0 }, '원 중심(통째 이동)');
    sameCircle(pathVerts(h, ci), circle(h).center, circle(h).radius);
  });

  it('대조 — 오목 CP가 꼭짓점 (5,0)만 담음: 원·해치 모두 그대로(599 규칙, 전과 같음)', async () => {
    const h = circleScene();
    const ci = pathIndex(h, 'C1');
    await stretchCP(h, CP_ONE_VERT);
    close(circle(h).center, { x: 0, y: 0 }, '원 중심(그대로)');
    sameCircle(pathVerts(h, ci), circle(h).center, circle(h).radius);
  });

  it('대조 — LWPOLYLINE 고리(반원 볼록 조각 둘)에서 지은 경로: 폴리선 꼭짓점이 다 들어 폴리선·해치 모두 통째(전과 같음)', async () => {
    const h = harness();
    const RING = [
      { x: 5, y: 0, bulge: 1 },
      { x: -5, y: 0, bulge: 1 },
    ];
    h.add(lwRing('P1', RING));
    h.add(hatch([{ flags: 3, polyline: { closed: true, verts: packBulge(RING) }, sources: ['P1'] }], true));
    const pi = pathIndex(h, 'P1');
    await stretchCP(h, CP_TWO_VERTS);
    const pl = poly(h);
    expect(hasVert(pl, { x: 8, y: 0 }), '폴리선 통째 이동').toBe(true);
    expect(hasVert(pl, { x: -2, y: 0 }), '폴리선 통째 이동').toBe(true);
    const hv = pathVerts(h, pi);
    expect(hv).toHaveLength(pl.length);
    hv.forEach((v, i) => {
      close(v, pl[i]!, `꼭짓점 ${i}`);
      expect(v.bulge, `볼록도 ${i}`).toBeCloseTo(pl[i]!.bulge, 12);
    });
  });

  it('대조 — 출처 없는 해치(파일에서 온 연관 아닌 해치): 어느 객체에서 왔는지 몰라 옛 규칙(꼭짓점이 다 들어 통째)', async () => {
    const h = circleScene({ noSources: true });
    await stretchCP(h, CP_TWO_VERTS);
    close(circle(h).center, { x: 0, y: 0 }, '원 중심(그대로)');
    const vs = pathVerts(h, 0);
    expect(hasVert(vs, { x: 8, y: 0 }), '해치 통째 이동').toBe(true);
    expect(hasVert(vs, { x: -2, y: 0 }), '해치 통째 이동').toBe(true);
  });
});
