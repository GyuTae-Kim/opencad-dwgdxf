/**
 * MASSPROP(2D 영역 질량 특성)과 REGION 면적: 구멍 있는 영역의 면적·도심·관성 모멘트·주 모멘트.
 * REGION은 ACIS 모서리의 정확한 곡선(원호·넙스)으로 적분하고, 같은 면의 안쪽 고리만 구멍(서로 다른 영역은 더한다).
 * REGION·UNION·SUBTRACT·INTERSECT는 ACIS 형상을 만들어야 해서 대신 쓸 명령을 알린다.
 * 737차: 측량 좌표(UTM)의 모양은 원점의 같은 모양을 옮긴 값과 같고, MASSPROP(massGroups)은 지금 UCS로 잰다.
 */
import { describe, expect, it } from 'vitest';
import type { Entity } from '../../src/core/model';
import { entityDefaults } from '../../src/core/model';
import { massProps, massPropsOfGroups, regionGroups, wiresToRings } from '../../src/edit/geom/massprop';
import { entityRings, massGroups, objectArea, registerCommands } from '../../src/app/commands';
import { satShape, setAcisShape } from '../../src/io/acis';
import { circlesFaceSat, halfDiscSat, nurbsCircleSat } from './acis-sat';
import { circle, line, lw } from './make';
import { makeHarness } from '../cmds2/harness';
import type { App } from '../../src/app/app';

const rect = (x0: number, y0: number, x1: number, y1: number) => [x0, y0, x1, y0, x1, y1, x0, y1];
const v = (x: number, y: number) => ({ x, y, z: 0 });
const region = (wires: [number, number][][]): Entity => ({ ...entityDefaults(), handle: '', type: 'REGION', wires: wires.map((w) => w.map(([x, y]) => v(x, y))) }) as Entity;

describe('구멍 판정(751차): 통째로 품은 고리만 구멍', () => {
  const area = (...rings: number[][]) => massProps(rings)!.area;
  it('조금 걸친 두 모양은 구멍이 아니라 더한다(전에는 첫 꼭짓점 하나만 보아 뺐다)', () => {
    expect(area(rect(0, 0, 10, 10), rect(5, 5, 11, 11))).toBeCloseTo(136, 9);
    expect(area(rect(0, 0, 10, 10), rect(5, 0, 15, 10))).toBeCloseTo(200, 9);
    // 같은 자리에 두 번 그린 것(전에는 서로를 구멍으로 보아 −200)
    expect(area(rect(0, 0, 10, 10), rect(0, 0, 10, 10))).toBeCloseTo(200, 9);
    // 좁은 모양이 가로질러 꼭짓점이 모두 밖인 때
    expect(area(rect(0, 0, 10, 10), rect(-5, 4, 15, 6))).toBeCloseTo(140, 9);
  });
  it('원에 내접한 사각형은 구멍(314.159 − 200)', () => {
    const ring = Array.from({ length: 128 }, (_, i) => [10 * Math.cos((i * Math.PI) / 64), 10 * Math.sin((i * Math.PI) / 64)]).flat();
    const whole = area(ring);
    // 꼭짓점이 꺾은선의 변 가운데 자리(조금 밖)에 오게 돌린다
    const a = Math.PI / 128;
    const sq = [0, 1, 2, 3].flatMap((i) => [10 * Math.cos(a + (i * Math.PI) / 2), 10 * Math.sin(a + (i * Math.PI) / 2)]);
    expect(area(ring, sq)).toBeCloseTo(whole - 200, 6);
  });
  it('안의 구멍·섬·변에 닿은 구멍·떨어진 둘은 전과 같다', () => {
    expect(area(rect(0, 0, 100, 100), rect(70, 40, 90, 60))).toBeCloseTo(9600, 9);
    expect(area(rect(0, 0, 100, 100), rect(20, 20, 80, 80), rect(40, 40, 60, 60))).toBeCloseTo(6800, 9);
    expect(area(rect(0, 0, 100, 100), rect(40, 0, 60, 20))).toBeCloseTo(9600, 9);
    expect(area(rect(0, 0, 10, 10), rect(50, 0, 60, 10))).toBeCloseTo(200, 9);
    // 고리의 방향·시작 꼭짓점과 관계없다
    expect(area(rect(0, 0, 100, 100), [90, 60, 90, 40, 70, 40, 70, 60])).toBeCloseTo(9600, 9);
  });
  it('원점에 대칭인 모양의 관성 곱은 0(끝자리 잡음 없음), 대칭이 아니면 그 값', () => {
    const ring = Array.from({ length: 128 }, (_, i) => [10 * Math.cos((i * Math.PI) / 64), 10 * Math.sin((i * Math.PI) / 64)]).flat();
    expect(massProps([ring])!.ixy).toBe(0);
    expect(massProps([rect(0, 0, 10, 6)])!.ixy).toBeCloseTo(900, 9);
  });
});

describe('massProps', () => {
  it('구멍 뚫린 직사각형(고리 방향과 관계없이 구멍은 뺀다)', () => {
    // 바깥 0..10 × 0..6, 구멍 2..4 × 2..4(같은 방향으로 줘도 구멍)
    const mp = massProps([rect(0, 0, 10, 6), rect(2, 2, 4, 4)])!;
    expect(mp.area).toBeCloseTo(56, 9);
    expect(mp.perimeter).toBeCloseTo(32 + 8, 9);
    expect(mp.box).toEqual([0, 0, 10, 6]);
    expect(mp.centroid[0]).toBeCloseTo(288 / 56, 9);
    expect(mp.centroid[1]).toBeCloseTo(3, 9);
    // 원점 기준: ∫y² = 720 − 112/3, ∫x² = 2000 − 112/3, ∫xy = 900 − 36
    expect(mp.ix).toBeCloseTo(720 - 112 / 3, 9);
    expect(mp.iy).toBeCloseTo(2000 - 112 / 3, 9);
    expect(mp.ixy).toBeCloseTo(864, 9);
    expect(mp.rx).toBeCloseTo(Math.sqrt((720 - 112 / 3) / 56), 9);
    // 도심 기준 주 모멘트: y = 3에 대칭이라 축은 X·Y
    const icx = 720 - 112 / 3 - 56 * 9;
    const icy = 2000 - 112 / 3 - (288 * 288) / 56;
    expect(mp.principal[0]!.i).toBeCloseTo(icx, 6);
    expect(mp.principal[0]!.dir).toEqual([1, 0]);
    expect(mp.principal[1]!.i).toBeCloseTo(icy, 6);
    expect(mp.principal[1]!.dir).toEqual([0, 1]);
  });
  it('돌린 직사각형의 주축은 변 방향', () => {
    const c = Math.cos(Math.PI / 6);
    const s = Math.sin(Math.PI / 6);
    const r = rect(-4, -1, 4, 1);
    const rot: number[] = [];
    for (let i = 0; i < r.length; i += 2) rot.push(r[i]! * c - r[i + 1]! * s, r[i]! * s + r[i + 1]! * c);
    const mp = massProps([rot])!;
    // 8 × 2: 약한 축 I = 8·2³/12, 강한 축 J = 2·8³/12
    expect(mp.principal[0]!.i).toBeCloseTo((8 * 8) / 12, 9);
    expect(mp.principal[1]!.i).toBeCloseTo((2 * 512) / 12, 9);
    const d = mp.principal[0]!.dir;
    expect(Math.abs(d[0] * c + d[1] * s)).toBeCloseTo(1, 9);
  });
  it('영역 모서리 선(순서·방향이 뒤섞임)을 고리로 잇는다', () => {
    const rings = wiresToRings(
      [
        [v(10, 0), v(10, 6)],
        [v(0, 0), v(10, 0)],
        [v(0, 6), v(0, 0)],
        [v(0, 6), v(10, 6)],
      ].map((w) => w),
    );
    expect(rings.length).toBe(1);
    expect(massProps(rings)!.area).toBeCloseTo(60, 9);
  });
  it('닫히지 않은 모서리는 고리가 아니다', () => {
    expect(wiresToRings([[v(0, 0), v(1, 0)], [v(1, 0), v(1, 1)]])).toEqual([]);
    expect(massProps([])).toBeNull();
  });
});

describe('객체의 고리와 면적', () => {
  it('원은 잘게 나눠 고리(면적 오차 아주 작음), 선은 아니다', () => {
    const r = entityRings(circle(0, 0, 5))!;
    const mp = massProps(r)!;
    expect(Math.abs(mp.area)).toBeCloseTo(Math.PI * 25, 4);
    expect(Math.abs(mp.ix)).toBeCloseTo((Math.PI * 625) / 4, 3);
    expect(entityRings(line(0, 0, 1, 1))).toBeNull();
  });
  it('REGION 면적·둘레(구멍 포함)', () => {
    const reg = region([
      [[0, 0], [10, 0], [10, 6], [0, 6], [0, 0]],
      [[2, 2], [4, 2], [4, 4], [2, 4], [2, 2]],
    ]);
    const a = objectArea(reg)!;
    expect(a.a).toBeCloseTo(56, 9);
    expect(a.per).toBeCloseTo(40, 9);
  });
});

describe('MASSPROP 명령', () => {
  function setup() {
    const h = makeHarness();
    (h.app as unknown as { entity(hd: string): Entity | undefined }).entity = (hd: string) => h.doc.entityIndex.get(hd);
    registerCommands(h.app as App);
    return h;
  }
  it('닫힌 폴리선 둘(안쪽은 구멍)과 선 하나: 선은 빼고 알린다', async () => {
    const h = setup();
    const o = h.add({ ...lw([[0, 0], [10, 0], [10, 6], [0, 6]], true), handle: '' } as Entity);
    const i = h.add({ ...lw([[2, 2], [4, 2], [4, 4], [2, 4]], true), handle: '' } as Entity);
    const l = h.add({ ...line(0, 0, 5, 5), handle: '' } as Entity);
    await h.run('MASSPROP', [{ sel: [o.handle, i.handle, l.handle] }, 'N']);
    expect(h.printed.some((t) => t.includes('1개는 뺐습니다'))).toBe(true);
    expect(h.printed).toContainEqual(expect.stringMatching(/^면적:\s+56(\.0+)?$/));
    expect(h.printed).toContainEqual(expect.stringMatching(/^도심:\s+X: 5\.14/));
    expect(h.prompts.at(-1)).toMatch(/^분석 결과를 파일에 쓰시겠습니까\?/);
  });
  it('REGION을 잰다', async () => {
    const h = setup();
    const r = h.add(region([[[0, 0], [4, 0]], [[4, 0], [4, 3]], [[4, 3], [0, 3]], [[0, 3], [0, 0]]]));
    await h.run('MASSPROP', [{ sel: [r.handle] }, '']);
    expect(h.printed).toContainEqual(expect.stringMatching(/^면적:\s+12(\.0+)?$/));
    expect(h.printed).toContainEqual(expect.stringMatching(/^둘레:\s+14(\.0+)?$/));
  });
  it('잴 것이 없으면 알린다', async () => {
    const h = setup();
    const l = h.add({ ...line(0, 0, 5, 5), handle: '' } as Entity);
    await h.run('MASSPROP', [{ sel: [l.handle] }]);
    expect(h.printed.at(-1)).toMatch(/^잴 영역이 없습니다/);
  });
  it('REGION·UNION·SUBTRACT·INTERSECT는 대신 쓸 명령을 알린다', async () => {
    const h = setup();
    for (const n of ['REGION', 'UNION', 'SUBTRACT', 'INTERSECT']) {
      await h.run(n, []);
      expect(h.printed.at(-1)).toContain('MASSPROP');
      expect(h.printed.at(-1)).toContain('BOUNDARY');
    }
  });
});

describe('REGION: ACIS 모서리의 정확한 곡선', () => {
  const reg = (sat: string): Entity => {
    const e = { ...entityDefaults(), handle: '', type: 'REGION' } as Entity;
    setAcisShape(e as never, satShape(sat));
    return e;
  };
  it('원 영역(r = 10): 화면용 다각형이 아니라 정확한 값(AutoCAD MASSPROP과 같은 소수 넷째 자리)', () => {
    const e = reg(circlesFaceSat([[0, 0, 10]]));
    const mp = massPropsOfGroups(regionGroups(e as never))!;
    expect(mp.area).toBeCloseTo(Math.PI * 100, 9);
    expect(mp.perimeter).toBeCloseTo(Math.PI * 20, 9);
    expect(mp.ix).toBeCloseTo((Math.PI * 1e4) / 4, 7);
    expect(mp.iy).toBeCloseTo((Math.PI * 1e4) / 4, 7);
    expect(mp.box.map((x) => +x.toFixed(9))).toEqual([-10, -10, 10, 10]);
    // 원은 주 모멘트가 같다: 방향은 X·Y(같은 방향 둘이 아니다)
    expect(mp.principal.map((p) => p.dir)).toEqual([
      [1, 0],
      [0, 1],
    ]);
    // 예전(모서리 선 다각형) 값과 다르다
    expect(Math.abs(massProps(wiresToRings((e as { wires: { x: number; y: number }[][] }).wires))!.area)).toBeLessThan(313.94);
    expect(objectArea(e)!.a).toBeCloseTo(314.1592654, 6);
  });
  it('반원(선 + 원호 반쪽): 면적·도심·둘레', () => {
    const mp = massPropsOfGroups(regionGroups(reg(halfDiscSat(5)) as never))!;
    expect(mp.area).toBeCloseTo((Math.PI * 25) / 2, 9);
    expect(mp.perimeter).toBeCloseTo(Math.PI * 5 + 10, 9);
    expect(mp.centroid[0]).toBeCloseTo(-20 / (3 * Math.PI), 9);
    expect(mp.box.map((x) => +x.toFixed(9))).toEqual([-5, -5, 0, 5]);
  });
  it('넙스(유리 2차) 원 영역', () => {
    const mp = massPropsOfGroups(regionGroups(reg(nurbsCircleSat(10)) as never))!;
    expect(mp.area).toBeCloseTo(Math.PI * 100, 7);
    expect(mp.perimeter).toBeCloseTo(Math.PI * 20, 7);
    expect(mp.box.map((x) => +x.toFixed(6))).toEqual([-10, -10, 10, 10]);
  });
  it('같은 면의 안쪽 고리는 구멍, 서로 다른 REGION은 더한다(AutoCAD와 같다)', () => {
    const holed = reg(circlesFaceSat([[0, 0, 10], [0, 0, 2]]));
    expect((holed as { acisLoops?: number[][][] }).acisLoops).toEqual([[[0], [1]]]);
    expect(massPropsOfGroups(regionGroups(holed as never))!.area).toBeCloseTo(Math.PI * 96, 9);
    const two = massGroups([reg(circlesFaceSat([[0, 0, 10]])), reg(circlesFaceSat([[0, 0, 2]]))]);
    expect(massPropsOfGroups(two.groups)!.area).toBeCloseTo(Math.PI * 104, 9);
    // 닫힌 객체끼리는 예전처럼 하나의 영역(안쪽은 구멍)
    const curves = massGroups([circle(0, 0, 10), circle(0, 0, 2)]);
    expect(massPropsOfGroups(curves.groups)!.area).toBeCloseTo(Math.PI * 96, 3);
  });
  it('MASSPROP 명령: 원 영역 면적 314.1593', async () => {
    const h = makeHarness();
    (h.app as unknown as { entity(hd: string): Entity | undefined }).entity = (hd: string) => h.doc.entityIndex.get(hd);
    registerCommands(h.app as App);
    const r = h.add(reg(circlesFaceSat([[0, 0, 10]])));
    await h.run('MASSPROP', [{ sel: [r.handle] }, '']);
    expect(h.printed).toContainEqual(expect.stringMatching(/^면적:\s+314\.1593$/));
    expect(h.printed).toContainEqual(expect.stringMatching(/^둘레:\s+62\.8319$/));
  });
});

describe('측량 좌표·UCS(737차)', () => {
  const reg = (sat: string): Entity => {
    const e = { ...entityDefaults(), handle: '', type: 'REGION' } as Entity;
    setAcisShape(e as never, satShape(sat));
    return e;
  };
  // UTM 좌표(원점에서 수백만) — 736차 넓이 시험과 같은 자리
  const X = 312345.678;
  const Y = 4123456.789;
  /** 원점의 같은 모양(near)을 (dx, dy)만큼 옮긴 맞는 값과 견준다: 면적·둘레·주 모멘트·방향은 같고 도심·경계 상자는 옮긴 값, 원점 기준 값은 평행축 정리 */
  function sameAsMoved(far: ReturnType<typeof massProps>, near: ReturnType<typeof massProps>, dx: number, dy: number) {
    const f = far!;
    const n = near!;
    const A = n.area;
    const cx = n.centroid[0] + dx;
    const cy = n.centroid[1] + dy;
    const icx = n.ix - A * n.centroid[1] ** 2;
    const icy = n.iy - A * n.centroid[0] ** 2;
    const icxy = n.ixy - A * n.centroid[0] * n.centroid[1];
    expect(f.area).toBeCloseTo(A, 6);
    expect(f.perimeter).toBeCloseTo(n.perimeter, 6);
    expect(f.centroid[0]).toBeCloseTo(cx, 6);
    expect(f.centroid[1]).toBeCloseTo(cy, 6);
    expect(f.box[0]).toBeCloseTo(n.box[0] + dx, 6);
    expect(f.box[3]).toBeCloseTo(n.box[3] + dy, 6);
    // 원점 기준 값은 10¹⁵쯤 — 상대 오차로(입력 좌표 자체의 끝자리 1e-11쯤)
    for (const [got, want] of [
      [f.ix, icx + A * cy * cy],
      [f.iy, icy + A * cx * cx],
      [f.ixy, icxy + A * cx * cy],
    ] as const)
      expect(Math.abs(got - want) / Math.abs(want)).toBeLessThan(1e-9);
    expect(f.rx).toBeCloseTo(Math.sqrt((icx + A * cy * cy) / A), 6);
    expect(f.ry).toBeCloseTo(Math.sqrt((icy + A * cx * cx) / A), 6);
    for (const k of [0, 1]) {
      expect(f.principal[k]!.i).toBeCloseTo(n.principal[k]!.i, 5);
      expect(f.principal[k]!.dir[0]).toBeCloseTo(n.principal[k]!.dir[0], 6);
      expect(f.principal[k]!.dir[1]).toBeCloseTo(n.principal[k]!.dir[1], 6);
    }
  }
  it('UTM 좌표의 사각형·구멍 사각형(닫힌 객체)은 원점의 같은 모양을 옮긴 값과 같다(전에는 면적 69.9680·도심 Y 4.27 어긋남·주 모멘트 I −225.78)', () => {
    const r = (x0: number, y0: number, w: number, h: number) => rect(x0, y0, x0 + w, y0 + h);
    const far = massProps([r(X, Y, 12.34, 5.67)])!;
    sameAsMoved(far, massProps([r(0, 0, 12.34, 5.67)]), X, Y);
    expect(far.area).toBeCloseTo(69.9678, 7);
    expect(far.principal[0]!.i).toBeCloseTo((12.34 * 5.67 ** 3) / 12, 5);
    sameAsMoved(massProps([r(X, Y, 10, 6), r(X + 2, Y + 2, 2, 2)]), massProps([r(0, 0, 10, 6), r(2, 2, 2, 2)]), X, Y);
    // TM 좌표(736차의 3.3 × 2.2 — 넓이 7.259995였던 것)
    sameAsMoved(massProps([r(200123.456, 550321.987, 3.3, 2.2)]), massProps([r(0, 0, 3.3, 2.2)]), 200123.456, 550321.987);
  });
  it('UTM 좌표의 REGION(ACIS 원·구멍 원·두 영역)도 원점의 같은 영역을 옮긴 값과 같다', () => {
    const at = (sat: string) => massPropsOfGroups(regionGroups(reg(sat) as never));
    sameAsMoved(at(circlesFaceSat([[X, Y, 10]])), at(circlesFaceSat([[0, 0, 10]])), X, Y);
    sameAsMoved(at(circlesFaceSat([[X, Y, 10], [X + 3, Y, 2]])), at(circlesFaceSat([[0, 0, 10], [3, 0, 2]])), X, Y);
    // 서로 다른 REGION 둘을 더해도(묶음마다 기준점이 다르다)
    const two = (dx: number, dy: number) => massPropsOfGroups(massGroups([reg(circlesFaceSat([[dx, dy, 10]])), reg(circlesFaceSat([[dx + 30, dy + 5, 4]]))]).groups);
    sameAsMoved(two(X, Y), two(0, 0), X, Y);
    // REGION의 AREA·LIST 면적(objectArea)도
    expect(objectArea(reg(circlesFaceSat([[X, Y, 10]])))!.a).toBeCloseTo(Math.PI * 100, 7);
  });
  it('MASSPROP은 지금 UCS로 잰다: UCS 원점·X축을 옮기면 UCS 좌표에 그린 같은 모양과 같은 값(AutoCAD 도움말 — 결과는 지금 UCS 기준)', () => {
    const a = Math.PI / 6;
    const u = { ox: X, oy: Y, angle: a };
    const W = (x: number, y: number): [number, number] => [X + x * Math.cos(a) - y * Math.sin(a), Y + x * Math.sin(a) + y * Math.cos(a)];
    // 닫힌 폴리선: UCS 좌표 (0, 0)~(10, 6) 사각형을 WCS로 그린 것
    const pl = lw([W(0, 0), W(10, 0), W(10, 6), W(0, 6)], true);
    const inUcs = massPropsOfGroups(massGroups([pl], u).groups)!;
    const local = massProps([rect(0, 0, 10, 6)])!;
    expect(inUcs.box.map((v) => +v.toFixed(6) + 0)).toEqual([0, 0, 10, 6]);
    expect(inUcs.centroid.map((v) => +v.toFixed(6) + 0)).toEqual([5, 3]);
    expect(inUcs.ix).toBeCloseTo(local.ix, 6);
    expect(inUcs.iy).toBeCloseTo(local.iy, 6);
    expect(inUcs.ixy).toBeCloseTo(local.ixy, 6);
    expect(inUcs.principal[0]!.i).toBeCloseTo(local.principal[0]!.i, 6);
    // 주 방향도 원점의 같은 모양과 같은 [1 0]·[0 1](전에는 끝자리 잡음으로 [-1 -0]·[-0 -1] — 축에 거의 나란할 때 작은 두 수의 비)
    expect(inUcs.principal.map((p) => p.dir.map((v) => +v.toFixed(9) + 0))).toEqual([
      [1, 0],
      [0, 1],
    ]);
    // 표준 UCS(기본)면 WCS 값 그대로
    expect(massPropsOfGroups(massGroups([pl]).groups)!.centroid[0]).toBeCloseTo(W(5, 3)[0], 6);
    // REGION(ACIS 원 — 중심·축 방향 벡터도 UCS로): UCS (3, 4)에 r = 2
    const [cx, cy] = W(3, 4);
    const rg = reg(circlesFaceSat([[cx, cy, 2]]));
    const mp = massPropsOfGroups(massGroups([rg], u).groups)!;
    expect(mp.box.map((v) => +v.toFixed(6) + 0)).toEqual([1, 2, 5, 6]);
    expect(mp.centroid.map((v) => +v.toFixed(6) + 0)).toEqual([3, 4]);
    expect(mp.ix).toBeCloseTo((Math.PI * 16) / 4 + Math.PI * 4 * 16, 6);
    expect(mp.iy).toBeCloseTo((Math.PI * 16) / 4 + Math.PI * 4 * 9, 6);
    expect(mp.ixy).toBeCloseTo(Math.PI * 4 * 12, 6);
  });
});
