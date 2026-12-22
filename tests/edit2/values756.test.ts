/**
 * 756차: 여러 줄(MLINE) 접합·도넛·타원 호·OVERKILL의 값과 줄 간격(표는 docs/CHANGELOG.md 756차 절). 값은 모두 손으로 셌다.
 */
import { describe, expect, it } from 'vitest';
import { belowPrevious } from '../../src/app/blockinsert';
import { registerDrawCommands } from '../../src/app/draw';
import { Picker } from '../../src/app/pick';
import { lwVertices } from '../../src/core/lwpoly';
import type { AttribEntity, EllipseEntity, Entity, LineEntity, LwPolylineEntity, MLineEntity, SplineEntity, Vec2 } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { overkill } from '../../src/edit/geom/overkill';
import { reverseSpline } from '../../src/edit/geom/query';
import { cornerJoint, cutAll, elementPolylines, mlineGeometry, teeJoint } from '../../src/edit/mline/geom';
import { rowHeightForLines } from '../../src/edit/table/style';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { type Input, makeHarness } from '../cmds2/harness';
import { arc, circle, ellipse, line, lw, newDoc, spline } from '../edit/make';

type XY = [number, number];
const r6 = (n: number) => +n.toFixed(6) + 0;
const xy = (p: Vec2): XY => [r6(p.x), r6(p.y)];

describe('MLEDIT 접합', () => {
  const ST = { name: 'S', handle: '', elements: [{ offset: 0.5 }, { offset: -0.5 }], startAngle: Math.PI / 2, endAngle: Math.PI / 2 } as unknown as Parameters<typeof mlineGeometry>[0]['style'];
  /** justification 0 위 · 1 가운데 · 2 아래 */
  const ml = (pts: XY[], scale = 2, justification = 1) => ({ ...entityDefaults(), type: 'MLINE', handle: 'M', ...mlineGeometry({ points: pts.map(([x, y]) => ({ x, y })), closed: false, style: ST, scale, justification }) }) as MLineEntity;
  const els = (e: MLineEntity) => Array.from({ length: e.elementCount }, (_, k) => elementPolylines(e, k).map((p) => p.map(xy)));
  const corner = (a: MLineEntity, b: MLineEntity) => {
    const r = cornerJoint(a, 0, { x: 2, y: 0 }, b, 0, { x: 12, y: 4 })!;
    return [els(r.a), els(r.b)];
  };

  it('구석 접합: 축척 2와 4 — 바깥은 바깥끼리 (14, −1), 안쪽은 안쪽끼리 (10, 1)에서 만난다', () => {
    expect(corner(ml([[0, 0], [10, 0]], 2), ml([[12, -5], [12, 5]], 4))).toEqual([
      [[[[0, 1], [10, 1]]], [[[0, -1], [14, -1]]]],
      [[[[10, 1], [10, 5]]], [[[14, -1], [14, 5]]]],
    ]);
  });
  it('구석 접합: 위 맞춤으로 거꾸로 그린 여러 줄 — 바깥 (12, −2), 안쪽 (10, 0)', () => {
    expect(corner(ml([[0, 0], [10, 0]], 2, 0), ml([[12, 5], [12, -5]], 2, 0))).toEqual([
      [[[[0, 0], [10, 0]]], [[[0, -2], [12, -2]]]],
      [[[[12, 5], [12, -2]]], [[[10, 5], [10, 0]]]],
    ]);
  });
  it('전부터 맞던 것: 폭과 맞춤이 같으면 (11, 1)·(13, −1)', () => {
    expect(corner(ml([[0, 0], [10, 0]]), ml([[12, -5], [12, 5]]))).toEqual([
      [[[[0, 1], [11, 1]]], [[[0, -1], [13, -1]]]],
      [[[[11, 1], [11, 5]]], [[[13, -1], [13, 5]]]],
    ]);
  });
  it('T·구석 접합은 앞서 낸 틈(3~5)을 메우지 않는다', () => {
    const cut = cutAll(ml([[0, 0], [20, 0]]), { x: 3, y: 0 }, { x: 5, y: 0 });
    const bar = ml([[12, -5], [12, 5]]);
    expect(els(teeJoint(cut, 0, { x: 2, y: 0 }, bar, 0, 'closed')!.a)).toEqual([
      [[[0, 1], [3, 1]], [[5, 1], [11, 1]]],
      [[[0, -1], [3, -1]], [[5, -1], [11, -1]]],
    ]);
    // 왼쪽 막대(x 0~2)에 잇고 오른쪽을 남긴다 — 시작점이 옮겨져도 틈은 제자리
    expect(els(teeJoint(cut, 0, { x: 15, y: 0 }, ml([[1, -5], [1, 5]]), 0, 'closed')!.a)).toEqual([
      [[[2, 1], [3, 1]], [[5, 1], [20, 1]]],
      [[[2, -1], [3, -1]], [[5, -1], [20, -1]]],
    ]);
    expect(els(cornerJoint(cut, 0, { x: 2, y: 0 }, bar, 0, { x: 12, y: 4 })!.a)).toEqual([
      [[[0, 1], [3, 1]], [[5, 1], [11, 1]]],
      [[[0, -1], [3, -1]], [[5, -1], [13, -1]]],
    ]);
  });
});

describe('DONUT·ELLIPSE 명령', () => {
  const run = async <T extends Entity>(cmd: string, inputs: Input[]) => {
    const h = makeHarness();
    registerDrawCommands(h.app);
    await h.run(cmd, inputs);
    return h.doc.blocks.get(MODEL_SPACE)!.entities.at(-1) as T;
  };

  it.each([[['20', '10']], [['10', '20']]])('도넛 지름 %j: 반지름 7.5, 폭 5(안쪽을 크게 넣어도 — 전에는 폭 −5)', async (d) => {
    const e = await run<LwPolylineEntity>('DONUT', [...d, '0,0', '']);
    expect(lwVertices(e).map((v) => [v.x, v.y, v.startWidth || e.constantWidth, v.endWidth || e.constantWidth])).toEqual([[-7.5, 0, 5, 5], [7.5, 0, 5, 5]]);
  });

  it.each([false, true])('도넛의 두 반쪽은 바깥 (±10, 0)과 안쪽 (±5, 0)에서 틈 없이 만난다(채우기 끔 = %s)', async (outline) => {
    const e = await run<LwPolylineEntity>('DONUT', ['10', '20', '0,0', '']);
    const doc = newDoc();
    doc.header.set('$FILLMODE', outline ? 0 : 1);
    doc.blocks.get(MODEL_SPACE)!.entities.push(e);
    doc.entityIndex.set(e.handle, e);
    const text = new TextEngine(null);
    const g = new Picker(doc, buildSpace(doc, MODEL_SPACE, { text }).list.entities, text, MODEL_SPACE).geometry(e.handle);
    const pts = (outline ? g.segs : g.tris) ?? [];
    const at: XY[] = [];
    for (let i = 0; i + 1 < pts.length; i += 2) at.push([pts[i]!, pts[i + 1]!]);
    expect(at.length).toBeGreaterThan(20);
    // 두 반쪽이 저마다 그 점을 가진다
    for (const x of [-10, -5, 5, 10]) expect(at.filter((q) => Math.hypot(q[0] - x, q[1]) < 1e-3).length).toBeGreaterThanOrEqual(2);
    // 모든 점은 반지름 10이나 5 위
    for (const q of at) expect(Math.min(Math.abs(Math.hypot(...q) - 10), Math.abs(Math.hypot(...q) - 5))).toBeLessThan(1e-3);
  });

  /** 타원 호의 두 끝점: c + a·cos u + b·sin u */
  const ends = (e: EllipseEntity) =>
    [e.startParam, e.endParam].map((u) =>
      xy({ x: e.center.x + e.majorAxis.x * Math.cos(u) - e.majorAxis.y * e.ratio * Math.sin(u), y: e.center.y + e.majorAxis.y * Math.cos(u) + e.majorAxis.x * e.ratio * Math.sin(u) }),
    );
  it.each([
    ['첫 축이 단축', ['A', '-10,0', '10,0', '0,20', '0', '90'], [[10, 0], [0, 20]]],
    ['첫 축이 단축, 90~180°', ['A', '-10,0', '10,0', '0,20', '90', '180'], [[0, 20], [-10, 0]]],
    ['중심(C)으로', ['A', 'C', '0,0', '10,0', '0,20', '0', '90'], [[10, 0], [0, 20]]],
    // 전부터 맞던 것: 첫 축이 장축, 매개변수는 늘 장축에서
    ['첫 축이 장축', ['A', '-10,0', '10,0', '0,5', '0', '90'], [[10, 0], [0, 5]]],
    ['첫 축이 단축, 매개변수 0~90', ['A', '-10,0', '10,0', '0,20', 'P', '0', '90'], [[0, 20], [-10, 0]]],
  ] as [string, Input[], XY[]][])('타원 호 — %s', async (_n, inputs, want) => {
    const e = await run<EllipseEntity>('ELLIPSE', inputs);
    expect(e.type).toBe('ELLIPSE');
    expect(ends(e)).toEqual(want);
    // 반시계 90°
    expect((((e.endParam - e.startParam) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)).toBeCloseTo(Math.PI / 2, 9);
  });
});

describe('OVERKILL', () => {
  const kill = (list: Entity[], tolerance?: number) => {
    const r = overkill(list, tolerance === undefined ? {} : { tolerance }).result;
    return { gone: (r.remove ?? []).map((h) => list.findIndex((e) => e.handle === h)), kept: r.replace ?? [] };
  };
  const Q = Math.PI / 2;

  it('장축을 반대로 적은 같은 타원, 같은 타원 호', () => {
    expect(kill([ellipse(5, 5, 10, 0, 0.5), ellipse(5, 5, -10, 0, 0.5)]).gone).toEqual([1]);
    // 0~90°의 호 = 반대 장축에서 180~270°
    expect(kill([ellipse(0, 0, 10, 0, 0.5, 0, Q), ellipse(0, 0, -10, 0, 0.5, 2 * Q, 3 * Q)]).gone).toEqual([1]);
    // 법선이 반대인 거울상: 같은 호를 −90~0°로 적는다
    expect(kill([ellipse(0, 0, 10, 0, 0.5, 0, Q), { ...ellipse(0, 0, 10, 0, 0.5, 3 * Q, 4 * Q), extrusion: { x: 0, y: 0, z: -1 } } as Entity]).gone).toEqual([1]);
    // 다른 호(반대쪽)·다른 크기는 그대로
    expect(kill([ellipse(0, 0, 10, 0, 0.5, 0, Q), ellipse(0, 0, -10, 0, 0.5, 0, Q)]).gone).toEqual([]);
    expect(kill([ellipse(0, 0, 10, 0, 0.5), ellipse(0, 0, -10, 0, 0.6)]).gone).toEqual([]);
  });
  it('거꾸로 그린 같은 스플라인', () => {
    const s = spline([[0, 0], [10, 20], [25, -5], [40, 10]]) as SplineEntity;
    const back = { ...reverseSpline(s), handle: 'R1' } as Entity;
    expect(kill([s, back]).gone).toEqual([1]);
    expect(kill([s, { ...spline([[0, 0], [10, 20], [25, -5], [40, 11]]), handle: 'R2' } as Entity]).gone).toEqual([]);
  });
  it('공차 0.1 안에서 살짝 돌아간 선: 덮인 선은 지우고, 겹친 선은 늘린다', () => {
    const long = () => line(0, 0, 100, 0);
    expect(kill([long(), line(10, 0.05, 60, -0.05)], 0.1).gone).toEqual([1]);
    expect(kill([line(10, 0.05, 60, -0.05), long()], 0.1).gone).toEqual([0]);
    const r = kill([long(), line(60, 0.05, 140, -0.05)], 0.1);
    expect(r.gone).toEqual([1]);
    expect(r.kept).toHaveLength(1);
    expect((r.kept[0] as LineEntity).end.x).toBeCloseTo(140, 6);
    // 공차보다 멀거나 기본 공차면 그대로
    expect(kill([long(), line(10, 0.2, 60, -0.05)], 0.1).gone).toEqual([]);
    expect(kill([long(), line(10, 0.05, 60, -0.05)])).toEqual({ gone: [], kept: [] });
  });
  it('끝만 닿은 짧은 선들(원을 64로 나눈 것)은 공차를 키워도 펴지지 않는다', () => {
    const at = (k: number): XY => [100 * Math.cos((k * Math.PI) / 32), 100 * Math.sin((k * Math.PI) / 32)];
    const chords = Array.from({ length: 64 }, (_, k) => line(...at(k), ...at(k + 1)));
    expect(kill(chords, 0.4)).toEqual({ gone: [], kept: [] });
  });
  it('전부터 맞던 것: 방향이 반대인 선·폴리선, 덮인 호', () => {
    expect(kill([line(0, 0, 10, 5), line(10, 5, 0, 0)]).gone).toEqual([1]);
    expect(kill([lw([[0, 0], [10, 0], [10, 10]]), lw([[10, 10], [10, 0], [0, 0]])]).gone).toEqual([1]);
    expect(kill([circle(0, 0, 10), arc(0, 0, 10, 20, 80)]).gone).toEqual([1]);
  });
});

describe('줄 간격 = 문자 높이의 5/3(DXF 참조 「3-on-5」)', () => {
  it('높이 3이면 줄마다 5 — 그리기, 표의 행 높이, 속성 정의의 다음 줄', () => {
    const l = new TextEngine(null).layoutMText({ text: 'A\\PA\\PA', height: 3, width: 0, attachment: 1, lineSpacingStyle: 1, lineSpacingFactor: 1 });
    expect([0, 1, 2].map((k) => r6(l.glyphs[k]!.m[5]))).toEqual([-3, -8, -13]);
    expect(rowHeightForLines(3, 3, 0)).toBeCloseTo(13, 12);
    expect(belowPrevious({ insert: { x: 1, y: 20, z: 0 }, height: 3, rotation: 0 } as AttribEntity).insert.y).toBeCloseTo(15, 12);
  });
});
