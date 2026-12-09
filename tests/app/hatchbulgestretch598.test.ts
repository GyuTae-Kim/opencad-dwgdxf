/**
 * 598차: 늘이기(STRETCH)가 원호(ARC) 객체에서 지은 해치 폴리선 경로의 볼록 조각을 원호 객체와 다른 규칙으로 늘이던 꼴.
 * - 점 찍어 지은 해치(edit/hatch/boundary.ts loopToPath — preferPoly)는 선·원호 경계를 폴리선 경로(원호 = 볼록 조각,
 *   출처 sources에 원호 핸들)로 짓는다(모깎기 모서리 사각형 등).
 * - 같은 명령의 원호 객체(edit/geom/stretch.ts ARC 갈래): 창 안의 끝점을 옮기고 현의 높이(h = b·c/2)를 지킨다.
 * - 해치 폴리선 경로(stretchHatch)는 꼭짓점만 옮기고 볼록도를 그대로 둬(LWPOLYLINE 규칙) — 모깎기 모서리 경계를 한쪽만 늘이면
 *   해치 모서리 호가 경계 원호 객체와 갈려 채움이 경계 밖·안으로 났다. 같은 편집에서 함께 바뀐 연관 해치는
 *   다시 짓기(app/modify.ts 연관 해치)를 건너뛰어 해치 제 규칙이 남는다.
 * - 그림과 견줌: 늘인 뒤 해치 볼록 조각의 호(bulgeArc — 볼록도 그리기 꼴)가 늘인 경계 원호 객체의 경로(entityPath)와 같은지.
 * - 대조: 원호 두 끝이 모두 창 안(통째 이동), LWPOLYLINE 경계에서 지은 폴리선 경로(볼록도 그대로 — LWPOLYLINE 객체와 같음),
 *   출처 없는 해치(파일에서 온 연관 아닌 해치 — 어느 객체에서 왔는지 몰라 옛 규칙 그대로).
 * - 세는 길: 596차 시험(hatcharcstretch596) 틀 — 명령 하네스에 진짜 STRETCH 명령을 등록하고 걸침 고르기만 바꿔 끼움.
 */
import { describe, expect, it } from 'vitest';
import type { ArcEntity, Entity, HatchEntity, LineEntity, LwPolylineEntity, Vec2 } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { registerModifyCommands } from '../../src/app/modify';
import { bulgeVertices, packBulge } from '../../src/core/lwpoly';
import { bulgeArc } from '../../src/geom/curves';
import { entityPath } from '../../src/edit/geom/path';
import { makeHarness } from '../cmds2/harness';

const P = (x: number, y: number, z = 0) => ({ x, y, z });
/** 90° 원호의 볼록도 */
const B = Math.tan(Math.PI / 8);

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

const line = (handle: string, a: Vec2, b: Vec2, reactors?: string[]): LineEntity => ({
  ...entityDefaults(),
  type: 'LINE',
  handle,
  start: P(a.x, a.y),
  end: P(b.x, b.y),
  ...(reactors ? { reactors } : {}),
});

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

/** 오른쪽 아래 모서리를 반지름 2로 모깎기한 10×10 영역 — 반시계 (0,0) → (8,0) ⌒ (10,2) → (10,10) → (0,10) */
const CORNER = [
  { x: 0, y: 0, bulge: 0 },
  { x: 8, y: 0, bulge: B },
  { x: 10, y: 2, bulge: 0 },
  { x: 10, y: 10, bulge: 0 },
  { x: 0, y: 10, bulge: 0 },
];

/** 같은 고리를 시계 방향으로(조각 i → i+1의 볼록도 = 원래 조각의 음수) */
function reversedLoop(vs: typeof CORNER): typeof CORNER {
  const n = vs.length;
  const out: typeof CORNER = [];
  for (let k = 0; k < n; k++) {
    const m = (n - k) % n;
    out.push({ x: vs[m]!.x, y: vs[m]!.y, bulge: -vs[(m - 1 + n) % n]!.bulge });
  }
  return out;
}

/** 선 넷과 모깎기 원호 A1(중심 (8,2)·반지름 2·270°~360°)과 그 해치 H1(점 찍어 지은 꼴 — 폴리선 경로) */
function arcScene(opt: { reverse?: boolean; noSources?: boolean } = {}) {
  const h = harness();
  const rx = opt.noSources ? undefined : ['H1'];
  h.add(line('L1', { x: 0, y: 0 }, { x: 8, y: 0 }, rx));
  h.add({ ...entityDefaults(), type: 'ARC', handle: 'A1', center: P(8, 2), radius: 2, startAngle: (3 * Math.PI) / 2, endAngle: 0, ...(rx ? { reactors: rx } : {}) } as ArcEntity);
  h.add(line('L2', { x: 10, y: 2 }, { x: 10, y: 10 }, rx));
  h.add(line('L3', { x: 10, y: 10 }, { x: 0, y: 10 }, rx));
  h.add(line('L4', { x: 0, y: 10 }, { x: 0, y: 0 }, rx));
  const vs = opt.reverse ? reversedLoop(CORNER) : CORNER;
  const path: HatchEntity['paths'][number] = { flags: 3, polyline: { closed: true, verts: packBulge(vs) } };
  if (!opt.noSources) path.sources = ['L1', 'A1', 'L2', 'L3', 'L4'];
  h.add(hatch([path], !opt.noSources));
  return h;
}

type Arc = { c: Vec2; r: number; a0: number; sw: number };
const at = (a: Arc, t: number): Vec2 => ({ x: a.c.x + a.r * Math.cos(a.a0 + a.sw * t), y: a.c.y + a.r * Math.sin(a.a0 + a.sw * t) });
const close = (p: Vec2, q: Vec2, what: string) => {
  expect(p.x, `${what} x`).toBeCloseTo(q.x, 9);
  expect(p.y, `${what} y`).toBeCloseTo(q.y, 9);
};

/** 해치 경로 0의 꼭짓점(OCS = 평면) */
const hatchVerts = (h: ReturnType<typeof harness>) => bulgeVertices((h.doc.entityIndex.get('H1') as HatchEntity).paths[0]!.polyline!.verts);

/** 해치 경로 0의 볼록 조각을 그리기 꼴 호로 */
function hatchBulgeArc(h: ReturnType<typeof harness>): Arc {
  const vs = hatchVerts(h);
  const i = vs.findIndex((v) => Math.abs(v.bulge) > 1e-12);
  expect(i).toBeGreaterThanOrEqual(0);
  const a = vs[i]!;
  const b = vs[(i + 1) % vs.length]!;
  const g = bulgeArc(a.x, a.y, b.x, b.y, a.bulge)!;
  return { c: { x: g.cx, y: g.cy }, r: g.r, a0: g.a0, sw: g.sweep };
}

/** 늘인 경계 원호 객체(A1)의 그림 경로 조각 */
function arcObject(h: ReturnType<typeof harness>): Arc {
  const pc = entityPath(h.doc.entityIndex.get('A1') as Entity)!.pieces[0]!;
  expect(pc.k).toBe('arc');
  return pc as unknown as Arc;
}

/** 같은 호인지(중심·반지름·가운데 점·두 끝 — 진행 방향은 따지지 않음) */
function sameArc(got: Arc, want: Arc) {
  close(got.c, want.c, '중심');
  expect(got.r, '반지름').toBeCloseTo(want.r, 9);
  close(at(got, 0.5), at(want, 0.5), '가운데');
  const g0 = at(got, 0);
  const w0 = at(want, 0);
  const fwd = Math.hypot(g0.x - w0.x, g0.y - w0.y) < 1e-6;
  close(fwd ? at(got, 0) : at(got, 1), at(want, 0), '한 끝');
  close(fwd ? at(got, 1) : at(got, 0), at(want, 1), '다른 끝');
}

const hasVert = (h: ReturnType<typeof harness>, q: Vec2) => hatchVerts(h).some((v) => Math.hypot(v.x - q.x, v.y - q.y) < 1e-9);

describe('598차: 늘이기 — 원호 객체에서 지은 해치 폴리선 볼록 조각이 원호 객체와 같은 규칙(현의 높이)', () => {
  it('모깎기 원호의 한 끝(10,2)만 창 안: 해치 볼록 조각이 경계 원호 객체처럼 현의 높이를 지킴', async () => {
    const h = arcScene();
    // 첫 구석은 해치 범위 상자 밖에서(하네스는 상자 안 점을 객체 찍기로 읽는다)
    await h.run('STRETCH', ['20,11', '9,1', '', '0,0', '5,0']);
    const a = arcObject(h);
    close(at(a, 1), { x: 15, y: 2 }, '경계 원호 끝');
    close(at(a, 0), { x: 8, y: 0 }, '경계 원호 시작(그대로)');
    expect(hasVert(h, { x: 15, y: 2 }), '해치도 늘었음').toBe(true);
    sameArc(hatchBulgeArc(h), a);
  });

  it('같은 꼴 — 시계 방향 고리(볼록도 음수), 다른 끝(8,0)만 창 안(아래로 늘임)', async () => {
    const h = arcScene({ reverse: true });
    await h.run('STRETCH', ['-1,-1', '9,1', '', '0,0', '0,-3']);
    const a = arcObject(h);
    close(at(a, 0), { x: 8, y: -3 }, '경계 원호 시작');
    close(at(a, 1), { x: 10, y: 2 }, '경계 원호 끝(그대로)');
    expect(hasVert(h, { x: 8, y: -3 }), '해치도 늘었음').toBe(true);
    sameArc(hatchBulgeArc(h), a);
  });

  it('대조 — 원호 두 끝이 모두 창 안: 원호는 통째 이동, 해치 볼록 조각도 같은 호(전과 같음)', async () => {
    const h = arcScene();
    await h.run('STRETCH', ['20,11', '7,-1', '', '0,0', '5,0']);
    const a = arcObject(h);
    close(a.c, { x: 13, y: 2 }, '경계 원호 중심(통째 이동)');
    expect(hasVert(h, { x: 0, y: 0 }), '해치 왼쪽 꼭짓점은 그대로').toBe(true);
    sameArc(hatchBulgeArc(h), a);
  });

  it('대조 — LWPOLYLINE 경계에서 지은 폴리선 경로: 볼록도 그대로(LWPOLYLINE 객체와 같은 규칙)', async () => {
    const h = harness();
    h.add({
      ...entityDefaults(),
      type: 'LWPOLYLINE',
      handle: 'P1',
      verts: packBulge(CORNER),
      closed: true,
      plinegen: false,
      constantWidth: 0,
      elevation: 0,
      reactors: ['H1'],
    } as LwPolylineEntity);
    h.add(hatch([{ flags: 3, polyline: { closed: true, verts: packBulge(CORNER) }, sources: ['P1'] }], true));
    await h.run('STRETCH', ['20,11', '9,1', '', '0,0', '5,0']);
    const pl = bulgeVertices((h.doc.entityIndex.get('P1') as LwPolylineEntity).verts);
    const hv = hatchVerts(h);
    expect(pl[2]!.x, '폴리선 꼭짓점이 늘었음').toBeCloseTo(15, 9);
    expect(pl[1]!.bulge, '폴리선 볼록도 그대로').toBeCloseTo(B, 12);
    expect(hv).toHaveLength(pl.length);
    hv.forEach((v, i) => {
      close(v, pl[i]!, `꼭짓점 ${i}`);
      expect(v.bulge, `볼록도 ${i}`).toBeCloseTo(pl[i]!.bulge, 12);
    });
  });

  it('대조 — 출처 없는 해치(파일에서 온 연관 아닌 해치): 어느 객체에서 왔는지 몰라 옛 규칙(볼록도 그대로)', async () => {
    const h = arcScene({ noSources: true });
    await h.run('STRETCH', ['20,11', '9,1', '', '0,0', '5,0']);
    expect(hasVert(h, { x: 15, y: 2 }), '해치도 늘었음').toBe(true);
    expect(hatchVerts(h)[1]!.bulge).toBeCloseTo(B, 12);
  });
});
