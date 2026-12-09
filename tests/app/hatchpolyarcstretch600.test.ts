/**
 * 600차: 늘이기(STRETCH)가 폴리선(LWPOLYLINE·2D POLYLINE) 볼록 조각에서 지은 해치 모서리 경로의 원호 모서리를
 * 폴리선 객체와 다른 규칙으로 늘이던 꼴(598차 다음 후보 ③ — 599차 다음 후보 ①의 앞 조각).
 * - 점 찍어 지은 해치(edit/hatch/boundary.ts detectBoundary → loopToPath)는 고리에 스플라인·타원이 있으면 모서리 경로로 짓고,
 *   폴리선 볼록 조각(edit/hatch/curves.ts bulgeVerts — 곡선 출처 = 폴리선 핸들)은 원호 모서리가 된다.
 * - 같은 명령의 폴리선 객체(edit/geom/stretch.ts LWPOLYLINE·POLYLINE 2d 갈래): 창 안 꼭짓점만 옮기고 볼록도는 그대로.
 * - 해치 원호 모서리(stretchArcEdge)는 596차 원호 규칙(현의 높이 — b' = b·c/c')으로 늘여, 볼록 조각 한 끝만 담은 창에서
 *   경계 폴리선 호와 해치 호가 갈렸다.
 * - 그림과 견줌: 늘인 뒤 해치 원호 모서리의 중심·반지름·두 끝이 같은 STRETCH 뒤 출처 객체(폴리선 조각 호 bulgeArc·원호 객체)와 같은지.
 * - 대조: ARC 객체 출처(596 규칙 그대로 — 원호 객체와 같음), 창이 경계 전체(통째 이동), 출처 없는 모서리 경로(옛 규칙 — 현의 높이).
 * - 세는 길: 599차 시험(hatchcirclestretch599) 틀 — 명령 하네스에 진짜 STRETCH 명령을 등록하고 걸침 고르기만 바꿔 끼움.
 */
import { describe, expect, it } from 'vitest';
import type { Entity, HatchEntity, LwPolylineEntity, PolylineEntity, Vec2 } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { registerModifyCommands } from '../../src/app/modify';
import { lwVertices } from '../../src/core/lwpoly';
import { polyVertices } from '../../src/core/polyverts';
import { hatchEdges } from '../../src/core/hatchedges';
import { bulgeArc } from '../../src/geom/curves';
import { detectBoundary } from '../../src/edit/hatch/boundary';
import { makeHarness } from '../cmds2/harness';
import { arc, line, lw, poly2d, spline } from '../edit/make';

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

type H = ReturnType<typeof harness>;

/**
 * 경계 — (0,0)→(10,0) 선, (10,0)→(10,10) 호(볼록도 0.5: 중심 (6.25,5)·반지름 6.25, 오른쪽 x 12.5까지), (10,10)→(0,0) 스플라인 S1
 * (차수 2, 조정점 (10,10)·(0,10)·(0,0)). 'lw'·'poly2d'는 앞 둘이 폴리선 P1 하나, 'arc'는 LINE L1 + ARC P1.
 * 해치 H1은 그 안을 점 찍어 채운 진짜 점 찍기 경로(스플라인이 있어 모서리 경로)
 */
function scene(src: 'lw' | 'poly2d' | 'arc', opt: { noSources?: boolean } = {}) {
  const h = harness();
  const rx = opt.noSources ? {} : { reactors: ['H1'] };
  const bound: Entity[] = [];
  if (src === 'lw') bound.push({ ...lw([[0, 0], [10, 0, 0.5], [10, 10]]), handle: 'P1', ...rx } as Entity);
  else if (src === 'poly2d') bound.push({ ...poly2d([[0, 0], [10, 0, 0.5], [10, 10]]), handle: 'P1', ...rx } as Entity);
  else {
    const t = Math.atan2(4, 3);
    bound.push({ ...line(0, 0, 10, 0), handle: 'L1', ...rx } as Entity);
    bound.push({ ...arc(6.25, 5, 6.25, 0, 0), startAngle: 2 * Math.PI - t, endAngle: t, handle: 'P1', ...rx } as Entity);
  }
  bound.push({ ...spline([[10, 10], [0, 10], [0, 0]], 2), handle: 'S1', ...rx } as Entity);
  for (const e of bound) h.add(e);
  const found = detectBoundary(h.doc, bound, { x: 5, y: 3 });
  expect(found, '점 찍기 경계').not.toBeNull();
  const paths = found!.paths.map((p) => {
    const q = { ...p };
    if (opt.noSources) delete q.sources;
    return q;
  });
  h.add(hatch(paths, !opt.noSources));
  return h;
}

interface Circ {
  c: Vec2;
  r: number;
  ends: [Vec2, Vec2];
}

type ArcEdge = Extract<ReturnType<typeof hatchEdges>[number], { type: 'arc' }>;

const hatchPath = (h: H) => (h.doc.entityIndex.get('H1') as HatchEntity).paths[0]!;

/** 해치 경로 0의 원호 모서리(하나여야) — 시작각에서 끝각까지 반시계 */
function hatchArc(h: H): Circ {
  const arcs = hatchEdges(hatchPath(h)).filter((e): e is ArcEdge => e.type === 'arc');
  expect(arcs, '해치 원호 모서리 하나').toHaveLength(1);
  const ed = arcs[0]!;
  const at = (a: number): Vec2 => ({ x: ed.center.x + ed.radius * Math.cos(a), y: ed.center.y + ed.radius * Math.sin(a) });
  return { c: { x: ed.center.x, y: ed.center.y }, r: ed.radius, ends: [at(ed.startAngle), at(ed.endAngle)] };
}

/** 폴리선 P1 둘째 조각(꼭짓점 1 → 2)의 호 — 그리기 꼴 bulgeArc */
function polySeg(h: H, kind: 'lw' | 'poly2d'): Circ & { bulge: number } {
  const e = h.doc.entityIndex.get('P1')!;
  const vs =
    kind === 'lw'
      ? lwVertices(e as LwPolylineEntity)
      : polyVertices(e as PolylineEntity).map((v) => ({ x: v.location.x, y: v.location.y, bulge: v.bulge }));
  const a = vs[1]!;
  const b = vs[2]!;
  const g = bulgeArc(a.x, a.y, b.x, b.y, a.bulge)!;
  expect(g, '폴리선 조각 호').toBeTruthy();
  return { c: { x: g.cx, y: g.cy }, r: g.r, ends: [{ x: a.x, y: a.y }, { x: b.x, y: b.y }], bulge: a.bulge };
}

/** 원호 객체 P1 */
function arcObj(h: H): Circ {
  const e = h.doc.entityIndex.get('P1') as Extract<Entity, { type: 'ARC' }>;
  const at = (a: number): Vec2 => ({ x: e.center.x + e.radius * Math.cos(a), y: e.center.y + e.radius * Math.sin(a) });
  return { c: { x: e.center.x, y: e.center.y }, r: e.radius, ends: [at(e.startAngle), at(e.endAngle)] };
}

const near = (p: Vec2, q: Vec2) => Math.hypot(p.x - q.x, p.y - q.y) < 1e-9;

/** 해치 호와 출처 호가 같은 그림인지 — 중심·반지름·두 끝(차례는 상관없음) */
function sameArc(hc: Circ, sc: Circ) {
  expect(hc.c.x, '호 중심 x').toBeCloseTo(sc.c.x, 9);
  expect(hc.c.y, '호 중심 y').toBeCloseTo(sc.c.y, 9);
  expect(hc.r, '호 반지름').toBeCloseTo(sc.r, 9);
  const same = (near(hc.ends[0], sc.ends[0]) && near(hc.ends[1], sc.ends[1])) || (near(hc.ends[0], sc.ends[1]) && near(hc.ends[1], sc.ends[0]));
  expect(same, `호 두 끝 ${JSON.stringify(hc.ends)} ↔ ${JSON.stringify(sc.ends)}`).toBe(true);
}

describe('600차: 늘이기 — 폴리선 볼록 조각에서 지은 해치 모서리 경로의 원호 모서리가 폴리선 객체와 같은 규칙(볼록도 그대로)', () => {
  it('자리 확인 — 점 찍기 경로는 모서리 경로(원호 모서리 하나 = 폴리선 둘째 조각 호, 출처 P1·S1)', () => {
    const h = scene('lw');
    const p = hatchPath(h);
    expect(p.polyline, '폴리선 경로 아님').toBeUndefined();
    expect(p.edgeData, '모서리 경로').toBeTruthy();
    expect(p.sources).toEqual(expect.arrayContaining(['P1', 'S1']));
    sameArc(hatchArc(h), polySeg(h, 'lw'));
  });

  it('창이 볼록 조각 끝 (10,10)만 담음: 폴리선은 꼭짓점만 옮고 볼록도 그대로 — 해치 원호 모서리도 그 호', async () => {
    const h = scene('lw');
    // 첫 구석은 객체 범위 상자 밖에서(하네스는 상자 안 점을 객체 찍기로 읽는다)
    await h.run('STRETCH', ['14,12', '8,8', '', '0,0', '0,5']);
    const s = polySeg(h, 'lw');
    expect(near(s.ends[1], { x: 10, y: 15 }), '폴리선 꼭짓점이 늘었음').toBe(true);
    expect(s.bulge, '폴리선 볼록도 그대로').toBeCloseTo(0.5, 12);
    sameArc(hatchArc(h), s);
  });

  it('창이 볼록 조각 다른 끝 (10,0)만 담음: 해치 원호 모서리도 늘인 폴리선 조각 호', async () => {
    const h = scene('lw');
    await h.run('STRETCH', ['14,-2', '8,2', '', '0,0', '3,0']);
    const s = polySeg(h, 'lw');
    expect(near(s.ends[0], { x: 13, y: 0 }), '폴리선 꼭짓점이 늘었음').toBe(true);
    expect(s.bulge, '폴리선 볼록도 그대로').toBeCloseTo(0.5, 12);
    sameArc(hatchArc(h), s);
  });

  it('2D POLYLINE 출처도 같음: 해치 원호 모서리 = 늘인 폴리선 조각 호(볼록도 그대로)', async () => {
    const h = scene('poly2d');
    await h.run('STRETCH', ['14,12', '8,8', '', '0,0', '0,5']);
    const s = polySeg(h, 'poly2d');
    expect(near(s.ends[1], { x: 10, y: 15 }), '폴리선 꼭짓점이 늘었음').toBe(true);
    expect(s.bulge, '폴리선 볼록도 그대로').toBeCloseTo(0.5, 12);
    sameArc(hatchArc(h), s);
  });

  it('대조 — ARC 객체 출처(LINE + ARC + 스플라인): 해치 원호 모서리 = 늘인 원호 객체(596 규칙 그대로 — 전과 같음)', async () => {
    const h = scene('arc');
    await h.run('STRETCH', ['14,12', '8,8', '', '0,0', '0,5']);
    const a = arcObj(h);
    expect(a.ends.some((q) => near(q, { x: 10, y: 15 })), '원호 끝이 늘었음').toBe(true);
    sameArc(hatchArc(h), a);
  });

  it('대조 — 창이 경계 전체: 폴리선·해치 모두 통째 이동(전과 같음)', async () => {
    const h = scene('lw');
    await h.run('STRETCH', ['14,12', '-2,-2', '', '0,0', '0,5']);
    const s = polySeg(h, 'lw');
    expect(near(s.ends[1], { x: 10, y: 15 }), '폴리선 통째 이동').toBe(true);
    sameArc(hatchArc(h), s);
  });

  it('대조 — 출처 없는 모서리 경로(파일에서 온 연관 아닌 해치): 어느 객체에서 왔는지 몰라 옛 규칙(현의 높이 2.5 지킴)', async () => {
    const h = scene('lw', { noSources: true });
    await h.run('STRETCH', ['14,12', '8,8', '', '0,0', '0,5']);
    const hc = hatchArc(h);
    const c1 = Math.hypot(hc.ends[0].x - hc.ends[1].x, hc.ends[0].y - hc.ends[1].y);
    expect(c1, '해치 호 현 길이(늘었음)').toBeCloseTo(15, 9);
    // 현의 높이 h = r − √(r² − c²/4)
    expect(hc.r - Math.sqrt(hc.r * hc.r - (c1 * c1) / 4), '현의 높이 그대로').toBeCloseTo(2.5, 9);
  });
});
