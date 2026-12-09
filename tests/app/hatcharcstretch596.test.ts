/**
 * 596차: 늘이기(STRETCH)가 해치 경계의 원호 조각을 원호 객체와 다르게 다루던 꼴.
 * - 같은 명령의 원호 객체(edit/geom/stretch.ts ARC 갈래): 걸침 영역 안의 끝점을 옮기고 현의 높이(sagitta)를 지켜 다시 짓는다
 *   (잡는 점 = 두 끝점 — 파일 머리 「호: 안의 끝점, 현의 높이는 그대로(AutoCAD와 같다)」).
 * - 해치(stretchHatch)는 원호 조각을 중심이 영역 안일 때만 통째로 옮겼다(잡는 점 = 중심) — 경계 원호의 끝점이 영역 안이고
 *   중심이 밖이면(얕은 원호·한쪽 끝만 든 창) 경계 원호 객체는 바뀌는데 해치 원호 조각은 그대로라 채움이 경계에서 떨어졌다.
 *   연관 해치도 같은 편집에서 함께 바뀐 해치는 다시 짓기(app/modify.ts 연관 해치)를 건너뛰어 해치 제 규칙이 남는다.
 * - 그림과 견줌: 늘인 뒤 해치 원호 조각(그리기·BOUNDARY가 쓰는 bpoly.ts hatchEdgePiece 꼴)이 늘인 경계 원호 객체의 경로와 같은지,
 *   해치 경계 조각이 끊김 없이 닫히는지.
 * - 세는 길: 165차 시험(editcmds2/stretch-pick165) 틀 — 명령 하네스에 진짜 STRETCH 명령(app/modify.ts)을 등록하고 걸침 고르기만 바꿔 끼움
 *   (진짜 App의 걸침 고르기는 장면 공간 색인이 있어야 해 그 틀이 없다).
 */
import { describe, expect, it } from 'vitest';
import type { ArcEntity, CircleEntity, Entity, HatchEdge, HatchEntity, LineEntity, Vec2 } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { registerModifyCommands } from '../../src/app/modify';
import { hatchEdges, packEdges } from '../../src/core/hatchedges';
import { hatchEdgePiece } from '../../src/edit/geom/bpoly';
import { entityPath } from '../../src/edit/geom/path';
import { makeHarness } from '../cmds2/harness';

const P = (x: number, y: number, z = 0) => ({ x, y, z });
const TAU = Math.PI * 2;
const norm = (a: number) => ((a % TAU) + TAU) % TAU;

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

const line = (handle: string, a: Vec2, b: Vec2): LineEntity => ({ ...entityDefaults(), type: 'LINE', handle, start: P(a.x, a.y), end: P(b.x, b.y), reactors: ['H1'] });

/**
 * 닫힌 영역 (0,0)→(10,0) → 원호(10,0)~(10,10) → (0,10) → (0,0)과 그 연관 SOLID 해치 H1(경계 조각 넷 — 원호는 반시계).
 * island: 영역 안 한 바퀴 원(섬 — 원 객체 C1과 해치 둘째 경로)
 */
function scene(cx: number, cy: number, island?: { c: Vec2; r: number }) {
  const h = harness();
  const r = Math.hypot(10 - cx, 0 - cy);
  const a0 = norm(Math.atan2(0 - cy, 10 - cx));
  const a1 = norm(Math.atan2(10 - cy, 10 - cx));
  h.add(line('L1', { x: 0, y: 0 }, { x: 10, y: 0 }));
  h.add({ ...entityDefaults(), type: 'ARC', handle: 'A1', center: P(cx, cy), radius: r, startAngle: a0, endAngle: a1, reactors: ['H1'] } as ArcEntity);
  h.add(line('L2', { x: 10, y: 10 }, { x: 0, y: 10 }));
  h.add(line('L3', { x: 0, y: 10 }, { x: 0, y: 0 }));
  const edges: HatchEdge[] = [
    { type: 'line', start: { x: 0, y: 0 }, end: { x: 10, y: 0 } },
    { type: 'arc', center: { x: cx, y: cy }, radius: r, startAngle: a0, endAngle: a1, ccw: true },
    { type: 'line', start: { x: 10, y: 10 }, end: { x: 0, y: 10 } },
    { type: 'line', start: { x: 0, y: 10 }, end: { x: 0, y: 0 } },
  ];
  const paths: HatchEntity['paths'] = [{ flags: 1, edgeData: packEdges(edges), sources: ['L1', 'A1', 'L2', 'L3'] }];
  if (island) {
    h.add({ ...entityDefaults(), type: 'CIRCLE', handle: 'C1', center: P(island.c.x, island.c.y), radius: island.r, reactors: ['H1'] } as CircleEntity);
    paths.push({ flags: 0, edgeData: packEdges([{ type: 'arc', center: { ...island.c }, radius: island.r, startAngle: 0, endAngle: TAU, ccw: true }]), sources: ['C1'] });
  }
  h.add({
    type: 'HATCH',
    ...entityDefaults(),
    handle: 'H1',
    patternName: 'SOLID',
    solid: true,
    associative: true,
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
  } as HatchEntity);
  return h;
}

type Arc = { c: Vec2; r: number; a0: number; sw: number };
const at = (a: Arc, t: number): Vec2 => ({ x: a.c.x + a.r * Math.cos(a.a0 + a.sw * t), y: a.c.y + a.r * Math.sin(a.a0 + a.sw * t) });
const close = (p: Vec2, q: Vec2, what: string) => {
  expect(p.x, `${what} x`).toBeCloseTo(q.x, 9);
  expect(p.y, `${what} y`).toBeCloseTo(q.y, 9);
};

/** 해치 경로 i의 조각들(그리기 꼴 — 진행 방향 있는 조각) */
function hatchPieces(h: ReturnType<typeof scene>, i: number) {
  const hh = h.doc.entityIndex.get('H1') as HatchEntity;
  return hatchEdges(hh.paths[i]!).map((ed) => hatchEdgePiece(ed)!);
}

/** 늘인 경계 원호 객체(A1)의 그림 경로 조각 */
function arcObject(h: ReturnType<typeof scene>, handle = 'A1'): Arc {
  const pc = entityPath(h.doc.entityIndex.get(handle) as Entity)!.pieces[0]!;
  expect(pc.k).toBe('arc');
  return pc as unknown as Arc;
}

/** 해치 원호 조각이 경계 원호 객체와 같은 곡선인지(중심·반지름·두 끝·가운데 점) */
function sameArc(got: Arc, want: Arc) {
  close(got.c, want.c, '중심');
  expect(got.r, '반지름').toBeCloseTo(want.r, 9);
  close(at(got, 0), at(want, 0), '시작');
  close(at(got, 1), at(want, 1), '끝');
  close(at(got, 0.5), at(want, 0.5), '가운데');
}

/** 해치 경계 조각이 끊김 없이 닫히는지(앞 조각 끝 = 다음 조각 시작) */
function closedLoop(h: ReturnType<typeof scene>) {
  const ps = hatchPieces(h, 0);
  const end = (p: (typeof ps)[number]): Vec2 => (p.k === 'line' ? p.b : at(p as unknown as Arc, 1));
  const start = (p: (typeof ps)[number]): Vec2 => (p.k === 'line' ? p.a : at(p as unknown as Arc, 0));
  ps.forEach((p, i) => close(end(p), start(ps[(i + 1) % ps.length]!), `조각 ${i} → ${(i + 1) % ps.length}`));
}

describe('596차: 늘이기 — 해치 경계 원호 조각이 원호 객체와 같은 규칙(끝점·현의 높이)', () => {
  it('얕은 원호(중심이 창 밖), 두 끝이 창 안: 해치 원호 조각이 경계 원호 객체와 함께 옮김 — 경계가 닫힘', async () => {
    const h = scene(-20, 5);
    await h.run('STRETCH', ['8,-1', '20,11', '', '0,0', '5,0']);
    const a = arcObject(h);
    close(a.c, { x: -15, y: 5 }, '경계 원호 중심(통째로 옮김)');
    sameArc(hatchPieces(h, 0)[1] as unknown as Arc, a);
    closedLoop(h);
  });

  it('얕은 원호, 한 끝(10,10)만 창 안: 해치 원호 조각이 경계 원호 객체처럼 그 끝만 옮기고 현의 높이를 지킴', async () => {
    const h = scene(-20, 5);
    // 첫 구석은 해치 범위 상자 밖에서(하네스는 상자 안 점을 객체 찍기로 읽는다)
    await h.run('STRETCH', ['20,11', '8,9', '', '0,0', '5,0']);
    const a = arcObject(h);
    close(at(a, 1), { x: 15, y: 10 }, '경계 원호 끝');
    sameArc(hatchPieces(h, 0)[1] as unknown as Arc, a);
    closedLoop(h);
  });

  it('대조 — 반원(중심도 창 안), 두 끝이 창 안: 전과 같이 통째로 옮김', async () => {
    const h = scene(10, 5);
    await h.run('STRETCH', ['8,-1', '20,11', '', '0,0', '5,0']);
    const a = arcObject(h);
    close(a.c, { x: 15, y: 5 }, '경계 원호 중심');
    sameArc(hatchPieces(h, 0)[1] as unknown as Arc, a);
    closedLoop(h);
  });

  it('대조 — 한 바퀴 원 조각(섬, 중심이 창 안): 원 객체처럼 중심으로 통째로 옮김', async () => {
    const h = scene(10, 5, { c: { x: 9, y: 5 }, r: 0.5 });
    await h.run('STRETCH', ['8,-1', '20,11', '', '0,0', '5,0']);
    const isle = hatchPieces(h, 1);
    expect(isle).toHaveLength(1);
    const c = arcObject(h, 'C1');
    close(c.c, { x: 14, y: 5 }, '원 객체 중심');
    const got = isle[0] as unknown as Arc;
    close(got.c, c.c, '섬 중심');
    expect(got.r).toBeCloseTo(0.5, 9);
    expect(Math.abs(got.sw)).toBeCloseTo(TAU, 9);
  });
});
