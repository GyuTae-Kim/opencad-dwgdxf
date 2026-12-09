/**
 * 599차: 늘이기(STRETCH)가 원(CIRCLE) 객체에서 지은 해치 폴리선 경로(반원 볼록 조각 둘)를 원 객체와 다른 규칙으로 늘이던 꼴.
 * - 점 찍어 지은 해치(edit/hatch/boundary.ts detectBoundary → loopToPath — preferPoly)는 원 한 바퀴를 폴리선 경로
 *   (반원 볼록 조각 둘, 출처 sources에 원 핸들)로 짓는다.
 * - 같은 명령의 원 객체(edit/geom/stretch.ts keyPoints CIRCLE 갈래): 중심이 창 안일 때만 통째 옮기고, 아니면 그대로.
 * - 해치 폴리선 경로(stretchHatch)는 창 안 꼭짓점만 옮기고 볼록도를 그대로 둬(LWPOLYLINE 규칙) — 창이 둘레 꼭짓점 하나만
 *   담으면 원은 그대로인데 해치 반원 하나가 끌려 원 밖으로 나왔고, 꼭짓점 하나와 중심을 담으면 원은 통째 옮는데 해치는
 *   한 꼭짓점만 옮아 일그러졌다.
 * - 그림과 견줌: 늘인 뒤 해치 볼록 조각마다 호(bulgeArc — 볼록도 그리기 꼴)의 중심·반지름이 늘인 원 객체와 같은지, 휜 각 합이 한 바퀴인지.
 * - 대조: 원 전체가 창 안(통째 이동), 중심만 창 안(해치는 늘이기에 안 걸리고 연관 다시 짓기로 따라옴),
 *   LWPOLYLINE(반원 볼록 조각 둘)에서 지은 경로(볼록도 그대로 — 폴리선 객체와 같음), 출처 없는 해치(옛 규칙 그대로).
 * - 세는 길: 598차 시험(hatchbulgestretch598) 틀 — 명령 하네스에 진짜 STRETCH 명령을 등록하고 걸침 고르기만 바꿔 끼움.
 */
import { describe, expect, it } from 'vitest';
import type { CircleEntity, HatchEntity, LwPolylineEntity, Vec2 } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { registerModifyCommands } from '../../src/app/modify';
import { bulgeVertices, packBulge } from '../../src/core/lwpoly';
import { bulgeArc } from '../../src/geom/curves';
import { detectBoundary } from '../../src/edit/hatch/boundary';
import { makeHarness } from '../cmds2/harness';

const P = (x: number, y: number, z = 0) => ({ x, y, z });

/** 명령 하네스 + 걸침 고르기(모형 공간 객체 전부 — 늘일지는 stretch가 영역으로 판단, 165차 틀) */
function harness() {
  const h = makeHarness();
  registerModifyCommands(h.app);
  const pk = h.app.picker() as unknown as Record<string, unknown>;
  pk.select = () => h.doc.blocks.get(MODEL_SPACE)!.entities.map((e) => e.handle);
  pk.selectPolygon = () => [];
  pk.selectFence = () => [];
  return h;
}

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

/** 원 C1(중심 (0,0)·반지름 5)과 그 안을 점 찍어 채운 해치 H1(진짜 점 찍기 경로 — 반원 볼록 조각 둘) */
function circleScene(opt: { noSources?: boolean } = {}) {
  const h = harness();
  const c = { ...entityDefaults(), type: 'CIRCLE', handle: 'C1', center: P(0, 0), radius: 5, ...(opt.noSources ? {} : { reactors: ['H1'] }) } as CircleEntity;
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

const close = (p: Vec2, q: Vec2, what: string) => {
  expect(p.x, `${what} x`).toBeCloseTo(q.x, 9);
  expect(p.y, `${what} y`).toBeCloseTo(q.y, 9);
};

/** 해치 경로 0의 꼭짓점(OCS = 평면) */
const hatchVerts = (h: ReturnType<typeof harness>) => bulgeVertices((h.doc.entityIndex.get('H1') as HatchEntity).paths[0]!.polyline!.verts);
const circle = (h: ReturnType<typeof harness>) => h.doc.entityIndex.get('C1') as CircleEntity;
const hasVert = (h: ReturnType<typeof harness>, q: Vec2) => hatchVerts(h).some((v) => Math.hypot(v.x - q.x, v.y - q.y) < 1e-9);

/** 해치 경로 0이 원(중심 c·반지름 r)과 같은 그림인지 — 볼록 조각마다 호의 중심·반지름, 휜 각 합 한 바퀴 */
function sameCircle(h: ReturnType<typeof harness>, c: Vec2, r: number) {
  const vs = hatchVerts(h);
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

describe('599차: 늘이기 — 원 객체에서 지은 해치 폴리선 경로(반원 볼록 조각 둘)가 원 객체와 같은 규칙(중심으로만 옮김)', () => {
  it('자리 확인 — 점 찍기 경로는 반원 볼록 조각 둘(꼭짓점 (5,0)·(-5,0), 출처 C1)', () => {
    const h = circleScene();
    expect(hatchVerts(h)).toHaveLength(2);
    expect(hasVert(h, { x: 5, y: 0 })).toBe(true);
    expect(hasVert(h, { x: -5, y: 0 })).toBe(true);
    expect((h.doc.entityIndex.get('H1') as HatchEntity).paths[0]!.sources).toEqual(['C1']);
    sameCircle(h, { x: 0, y: 0 }, 5);
  });

  it('창이 둘레 꼭짓점 (5,0)만 담음(중심 밖): 원은 그대로 — 해치도 원 그대로', async () => {
    const h = circleScene();
    // 첫 구석은 해치 범위 상자 밖에서(하네스는 상자 안 점을 객체 찍기로 읽는다)
    await h.run('STRETCH', ['7,1', '4,-1', '', '0,0', '3,0']);
    close(circle(h).center, { x: 0, y: 0 }, '원 중심(그대로)');
    sameCircle(h, circle(h).center, circle(h).radius);
  });

  it('창이 꼭짓점 (5,0)과 중심을 담음: 원은 통째 옮음 — 해치도 옮은 원 그대로', async () => {
    const h = circleScene();
    await h.run('STRETCH', ['7,1', '-1,-1', '', '0,0', '3,0']);
    close(circle(h).center, { x: 3, y: 0 }, '원 중심(통째 이동)');
    sameCircle(h, circle(h).center, circle(h).radius);
  });

  it('대조 — 원 전체가 창 안: 원·해치 모두 통째 이동(전과 같음)', async () => {
    const h = circleScene();
    await h.run('STRETCH', ['7,6', '-7,-6', '', '0,0', '3,0']);
    close(circle(h).center, { x: 3, y: 0 }, '원 중심(통째 이동)');
    sameCircle(h, circle(h).center, circle(h).radius);
  });

  it('대조 — 중심만 창 안(꼭짓점 밖): 해치는 늘이기에 안 걸리고 연관 다시 짓기로 원을 따라옴(전과 같음)', async () => {
    const h = circleScene();
    await h.run('STRETCH', ['1,6', '-1,-1', '', '0,0', '3,0']);
    close(circle(h).center, { x: 3, y: 0 }, '원 중심(통째 이동)');
    sameCircle(h, circle(h).center, circle(h).radius);
  });

  it('대조 — LWPOLYLINE(반원 볼록 조각 둘)에서 지은 경로: 창 안 꼭짓점만 옮기고 볼록도 그대로(폴리선 객체와 같은 규칙)', async () => {
    const h = harness();
    const RING = [
      { x: 5, y: 0, bulge: 1 },
      { x: -5, y: 0, bulge: 1 },
    ];
    h.add({
      ...entityDefaults(),
      type: 'LWPOLYLINE',
      handle: 'P1',
      verts: packBulge(RING),
      closed: true,
      plinegen: false,
      constantWidth: 0,
      elevation: 0,
      reactors: ['H1'],
    } as LwPolylineEntity);
    h.add(hatch([{ flags: 3, polyline: { closed: true, verts: packBulge(RING) }, sources: ['P1'] }], true));
    await h.run('STRETCH', ['7,1', '4,-1', '', '0,0', '3,0']);
    const pl = bulgeVertices((h.doc.entityIndex.get('P1') as LwPolylineEntity).verts);
    const hv = hatchVerts(h);
    expect(pl[0]!.x, '폴리선 꼭짓점이 늘었음').toBeCloseTo(8, 9);
    expect(pl[0]!.bulge, '폴리선 볼록도 그대로').toBeCloseTo(1, 12);
    expect(hv).toHaveLength(pl.length);
    hv.forEach((v, i) => {
      close(v, pl[i]!, `꼭짓점 ${i}`);
      expect(v.bulge, `볼록도 ${i}`).toBeCloseTo(pl[i]!.bulge, 12);
    });
  });

  it('대조 — 출처 없는 해치(파일에서 온 연관 아닌 해치): 어느 객체에서 왔는지 몰라 옛 규칙(창 안 꼭짓점만·볼록도 그대로)', async () => {
    const h = circleScene({ noSources: true });
    await h.run('STRETCH', ['7,1', '4,-1', '', '0,0', '3,0']);
    expect(hasVert(h, { x: 8, y: 0 }), '해치 꼭짓점이 늘었음').toBe(true);
    expect(hasVert(h, { x: -5, y: 0 }), '다른 꼭짓점은 그대로').toBe(true);
    for (const v of hatchVerts(h)) expect(Math.abs(v.bulge)).toBeCloseTo(1, 12);
  });
});
