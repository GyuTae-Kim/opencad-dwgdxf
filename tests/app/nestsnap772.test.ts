/**
 * 772차: 형상이 어디에 들어 있든 같은 객체 스냅(표는 docs/CHANGELOG.md 772차 절). 전에는 블록 참조 안의 원 · 호 · 타원의 테두리로 중심을 잡을 수 없었고,
 * 닫힌 폴리선의 기하학적 중심, 접점, 연장의 획득점도 맨 위의 객체에만 있었다. 무작위의 답은 소스의 셈을 쓰지 않고 따로 구한다(nestmodel.ts)
 */
import { describe, expect, it } from 'vitest';
import { viewportXf } from '../../src/app/scene';
import { type SnapPoint, findExtAnchor, findSnaps, polygonCentroid } from '../../src/app/snap';
import { piecesNear } from '../../src/app/snap-exact';
import type { SnapKind } from '../../src/app/view';
import { modelToPaperVp, viewportSnaps } from '../../src/app/vpsnap';
import type { CadDocument, Entity, InsertEntity, ViewportEntity } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { newViewport } from '../../src/edit/filecmds/layoutgeom';
import { pieceNearest } from '../../src/edit/geom/curve';
import { enableXclipOps, setXclipOps } from '../../src/edit/xclip';
import { P, add, arc, circle, defineBlock, ellipse, insert, line, lw, newDoc, rect } from '../hatch/helpers';
import { type Pt, define, insertOf, of, pickerOf, put, randomItems, reseed, roll, run, table } from './nestmodel';

const at = (doc: CadDocument, p: Pt, kinds: SnapKind[], ap = 1, base: Pt | null = null, ctx?: Parameters<typeof findSnaps>[6]): SnapPoint | undefined => findSnaps(doc, pickerOf(doc), p, ap, new Set(kinds), base, ctx)[0];
const xy = (s: { x: number; y: number } | null | undefined, n = 6): string => (s ? `${s.x.toFixed(n)}, ${s.y.toFixed(n)}` : '없음');
const array = (e: Entity, cols: number, rows: number, dx: number, dy: number): InsertEntity => ({ ...e, columnCount: cols, rowCount: rows, columnSpacing: dx, rowSpacing: dy }) as InsertEntity;
/** 세계 좌표의 네모로 자른 참조 */
function clip(doc: CadDocument, e: InsertEntity, [x0, y0, x1, y1]: readonly [number, number, number, number]): InsertEntity {
  let n = 0;
  let out = e;
  const poly = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => ({ x: x!, y: y! }));
  for (const op of setXclipOps(doc, e, MODEL_SPACE, poly, () => `${e.handle}X${n++}`)) {
    if (op.kind === 'modify') out = op.after as InsertEntity;
    else if (op.kind === 'object') doc.objects.set(op.key, op.after as never);
  }
  return out;
}

describe('따로 셈한 답과', () => {
  it('자리 다섯 × 삽입의 꼴 다섯 × 객체 열넷 × 모드 열셋', () => {
    const t = run(7720, 50, 3);
    expect(t.wrong.slice(0, 5)).toEqual([]);
    // 헛돌지 않았는지: 블록 안에서 모드마다 답이 있는 것을 적어도 몇 개씩 보았다
    const seen = (k: string): number => [...t.seen].filter(([x]) => x.startsWith('자리') && !x.startsWith('자리 바로') && x.endsWith(` ${k}`)).reduce((n, [, v]) => n + v[1], 0);
    expect(['cen', 'gcen', 'tan지연', 'nea', 'par'].filter((k) => seen(k) < 5)).toEqual([]);
    expect(table(t, '객체').split('\n').length).toBeGreaterThan(14);
  });

  it('옮기기만 한 블록은 풀어 놓은 것과 모든 모드를 켠 목록까지 같다(차례 포함)', () => {
    reseed(77201);
    const kinds: SnapKind[] = ['end', 'mid', 'cen', 'gcen', 'nod', 'qua', 'int', 'per', 'tan', 'nea'];
    const bad: string[] = [];
    let n = 0;
    for (let i = 0; i < 8; i++) {
      const items = randomItems(5).filter(({ type }) => type !== '글자' && type !== '점');
      const [a, b] = [newDoc(), newDoc()];
      put(a, ...items.map((x) => x.e));
      define(b, 'B', items.map((x) => x.e));
      put(b, insertOf('B', { at: [0, 0, 0], s: [1, 1, 1], rot: 0, n: [0, 0, 1], cols: 1, rows: 1, dx: 0, dy: 0 }));
      const [pa, pb] = [pickerOf(a), pickerOf(b)];
      const curves = items.flatMap((x) => x.curves);
      for (let k = 0; k < 6; k++) {
        const c = curves[Math.floor(roll() * curves.length)];
        if (!c) continue;
        const [x, y] = c.p(of(Math.max(c.a, -9), Math.min(c.b, 9)));
        const [p, base, late] = [{ x: x + of(-0.5, 0.5), y: y + of(-0.5, 0.5) }, { x: of(-30, 30), y: of(-30, 30) }, k % 3 === 2];
        const list = (doc: CadDocument, pk: typeof pa): string[] => findSnaps(doc, pk, p, 1.2, new Set(kinds), late ? null : base, late ? { deferTan: true, deferTanLines: k === 5 } : undefined).map((s) => `${s.kind} ${xy(s, 5)}${s.deferred ? ` ${s.piece?.k}` : ''}`);
        const [u, v] = [list(a, pa), list(b, pb)];
        n += u.length;
        // 맨 위의 호는 그려진 상자가 커서에 닿을 때만 후보라 블록에서 더 나올 수는 있다
        if (u.some((s) => !v.includes(s)) || u[0] !== v[0]) bad.push(`${xy(p)} ${u.join(' | ')} ≠ ${v.join(' | ')}`);
      }
    }
    expect(bad).toEqual([]);
    expect(n).toBeGreaterThan(60);
  });
});

describe('가운데와 넓이 중심', () => {
  it('다르게 늘인 원 · 기운 참조 · 뒤집힌 참조의 테두리로 중심을 잡고 Z를 안다', () => {
    const doc = newDoc();
    defineBlock(doc, 'B', [circle(10, 4, 5), rect(30, 0, 40, 6)]);
    const wide = { ...insert('B', 100, 0, 2, 0.5, 30), handle: 'W' } as InsertEntity;
    const down = { ...insert('B', 0, 100), handle: 'D', extrusion: P(0, 0, -1), insert: P(0, 100, 7) } as InsertEntity;
    add(doc, wide, down);
    const [c, s] = [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)];
    const put2 = (x: number, y: number): Pt => ({ x: 100 + c * x * 2 - s * y * 0.5, y: s * x * 2 + c * y * 0.5 });
    const rim = put2(10 + 5 * Math.cos(2), 4 + 5 * Math.sin(2));
    expect(xy(at(doc, rim, ['cen']))).toBe(xy(put2(10, 4)));
    expect(xy(at(doc, put2(35, 0.1), ['gcen']))).toBe(xy(put2(35, 3)));
    // 아래로 뒤집힌 평면: X와 Z가 반대
    const got = at(doc, { x: -10 - 5 * Math.cos(1), y: 104 + 5 * Math.sin(1) }, ['cen'])!;
    expect([xy(got), got.z]).toEqual([xy({ x: -10, y: 104 }), -7]);
    // 테두리에서 먼 자리는 잡지 않는다
    expect(at(doc, put2(10 + 2.5, 4), ['gcen'])).toBeUndefined();
    expect(at(doc, put2(17, 30), ['cen'])).toBeUndefined();
  });

  it('볼록 구간이 있는 도형의 넓이 중심은 손으로 푼 값이고, 측량 좌표에서도 같다', () => {
    // 반지름 1인 반원: 중심에서 4/3π
    const half = (x: number, y: number) => polygonCentroid([{ x: x - 1, y, bulge: 0 }, { x: x + 1, y, bulge: 1 }])!;
    expect(half(0, 0).y).toBeCloseTo(4 / (3 * Math.PI), 13);
    const [X, Y] = [412345.5, 4123456.25];
    expect(half(X, Y).y - Y).toBeCloseTo(4 / (3 * Math.PI), 8);
    // 거의 곧은 볼록, 넓이가 없는 것, 빈 것
    const flat = polygonCentroid([{ x: 0, y: 0, bulge: 1e-7 }, { x: 4, y: 0, bulge: 0 }, { x: 4, y: 2, bulge: 0 }, { x: 0, y: 2, bulge: 0 }])!;
    expect([flat.x.toFixed(6), flat.y.toFixed(6)]).toEqual(['2.000000', '1.000000']);
    expect(polygonCentroid([{ x: 0, y: 0, bulge: 0 }, { x: 4, y: 0, bulge: 0 }])).toBeNull();
    expect(polygonCentroid([])).toBeNull();
  });

  it('돌아간 블록을 다르게 늘인 원의 사분점은 보이는 타원의 축 끝이다', () => {
    const doc = newDoc();
    defineBlock(doc, 'IN', [{ ...circle(0, 0, 5) }]);
    defineBlock(doc, 'OUT', [insert('IN', 0, 0, 1, 1, 45), ellipse(40, 0, 6, 0, 0.5)]);
    add(doc, insert('OUT', 0, 0, 2, 1));
    // 안쪽 원의 0도는 (2·5cos45°, 5sin45°)로 가지만 보이는 타원의 축 끝은 (10, 0)이다
    expect(xy(at(doc, { x: 9.8, y: 0.2 }, ['qua']))).toBe(xy({ x: 10, y: 0 }));
    expect(at(doc, { x: 10 * Math.SQRT1_2, y: 5 * Math.SQRT1_2 }, ['qua'])).toBeUndefined();
    expect(xy(at(doc, { x: 80, y: 3.1 }, ['qua']))).toBe(xy({ x: 80, y: 3 }));
  });
});

describe('가려진 자리와 다른 칸', () => {
  it('자르기 경계 밖의 테두리 · 중심 · 접점은 잡지 않고, 지연된 접점은 보이는 자리에', () => {
    const doc = newDoc();
    defineBlock(doc, 'B', [circle(0, 0, 10)]);
    // 오른쪽 위만 보인다(중심은 경계 밖) · 왼쪽 반이 보인다(중심은 안)
    add(doc, clip(doc, { ...insert('B', 0, 0), handle: 'A' } as InsertEntity, [2, 2, 20, 20]), clip(doc, { ...insert('B', 100, 0), handle: 'C' } as InsertEntity, [80, -20, 101, 20]));
    const on = (x: number, a: number): Pt => ({ x: x + 10 * Math.cos(a), y: 10 * Math.sin(a) });
    expect(at(doc, on(0, 0.8), ['cen'])).toBeUndefined();
    expect(at(doc, on(0, 0.8), ['nea'])).toBeDefined();
    expect(at(doc, on(0, 3), ['cen'])).toBeUndefined();
    expect(xy(at(doc, on(100, 2.5), ['cen']))).toBe(xy({ x: 100, y: 0 }));
    expect(at(doc, on(100, 0.3), ['cen'])).toBeUndefined();
    // 밖의 점 (20, 0)에서 그은 접선의 발은 60도와 −60도: 위의 것만 보인다
    expect(xy(at(doc, on(0, Math.PI / 3), ['tan'], 1, { x: 20, y: 0 }))).toBe(xy(on(0, Math.PI / 3)));
    expect(at(doc, on(0, -Math.PI / 3), ['tan'], 1, { x: 20, y: 0 })).toBeUndefined();
    // 경계는 y = 2에서 원을 자른다: 커서는 그 아래, 잡히는 자리는 경계 위
    const late = at(doc, { x: 9.9, y: 1.6 }, ['tan'], 1, null, { deferTan: true })!;
    expect([Math.abs(Math.hypot(late.x, late.y) - 10) < 1e-6, late.y >= 2 - 1e-6 && late.y < 2.05, late.piece?.k]).toEqual([true, true, 'arc']);
    expect(at(doc, on(0, -0.5), ['tan'], 1, null, { deferTan: true })).toBeUndefined();
  });

  it('다중 삽입의 모든 칸에서 잡히고, 첫 칸의 것만 이을 객체를 안다', () => {
    const doc = newDoc();
    defineBlock(doc, 'B', [{ ...circle(8, 5, 4), handle: 'C1' }, { ...lw([[20, 0], [30, 0], [30, 8, 0.5], [20, 8]], true), handle: 'P1' }]);
    const e = { ...array(insert('B', 50, 20), 4, 3, 45, 30), handle: 'M1' } as InsertEntity;
    add(doc, e);
    const pk = pickerOf(doc);
    const bad: string[] = [];
    const g = polygonCentroid([{ x: 20, y: 0, bulge: 0 }, { x: 30, y: 0, bulge: 0 }, { x: 30, y: 8, bulge: 0.5 }, { x: 20, y: 8, bulge: 0 }])!;
    for (const [i, j] of [[0, 0], [1, 0], [3, 2]] as const) {
      const [ox, oy] = [50 + 45 * i, 20 + 30 * j];
      for (const [kind, x, y, wx, wy, h] of [['cen', 8, 9, 8, 5, 'C1'], ['gcen', 25, 0, g.x, g.y, 'P1']] as const) {
        const s = findSnaps(doc, pk, { x: ox + x + 0.1, y: oy + y + 0.1 }, 1, new Set([kind]))[0];
        const want = [xy({ x: ox + wx, y: oy + wy }), i || j ? undefined : [['M1', h]]];
        if (JSON.stringify([xy(s), s?.on]) !== JSON.stringify(want)) bad.push(`${kind} ${i} ${j}: ${xy(s)} ${JSON.stringify(s?.on)}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('연장의 획득점: 원으로 보이는 호와 곧은 것의 끝만', () => {
    const doc = newDoc();
    defineBlock(doc, 'B', [arc(0, 0, 10, 0, 90), line(30, 0, 40, 5), circle(60, 0, 5)]);
    add(doc, insert('B', 100, 0, 2, 2, 90), insert('B', 0, 100, 2, 1));
    const pk = pickerOf(doc);
    const get = (x: number, y: number) => findExtAnchor(pk, { x, y }, 1, doc);
    const a = get(100.2, 20.1)!;
    expect([xy(a.p), a.arc && [a.arc.cx, a.arc.cy, a.arc.r].map((v) => +v.toFixed(6))]).toEqual([xy({ x: 100, y: 20 }), [100, 0, 20]]);
    // 다르게 늘여 타원으로 보이는 호, 원, 블록을 보지 않는 물음
    expect(get(20.1, 100)).toBeNull();
    expect(get(130, 0)).toBeNull();
    expect(findExtAnchor(pk, { x: 100.2, y: 20.1 }, 1)).toBeNull();
    const l = get(80.1, 105.1)!;
    expect([xy(l.p), xy(l.dir)]).toEqual([xy({ x: 80, y: 105 }), xy({ x: 20 / Math.hypot(20, 5), y: 5 / Math.hypot(20, 5) })]);
    // 맨 위의 기운 호도 보이는 모양은 타원이다
    const top = newDoc();
    add(top, { ...arc(0, 0, 10, 0, 90), extrusion: P(0.6, 0, 0.8) } as Entity);
    expect(findExtAnchor(pickerOf(top), at(top, { x: 0, y: 10 }, ['end'], 30)!, 1, top)).toBeNull();
  });
});

describe('커서를 움직일 때', () => {
  it('블록의 조각을 모두 보지 않는다', () => {
    const doc = newDoc();
    // 겹친 블록 스물 × 원 삼백 = 육천
    defineBlock(doc, 'IN', Array.from({ length: 300 }, (_, i) => circle((i % 20) * 10, Math.floor(i / 20) * 10, 3)));
    defineBlock(doc, 'OUT', Array.from({ length: 20 }, (_, i) => insert('IN', (i % 5) * 250, Math.floor(i / 5) * 200)));
    add(doc, { ...insert('OUT', 0, 0), handle: 'BIG' } as Entity);
    const pk = pickerOf(doc);
    const work = { boxes: 0 };
    const got = piecesNear(doc, pk, 'BIG', { x: 553, y: 230 }, 1, work);
    expect([got.length, xy(findSnaps(doc, pk, { x: 553, y: 230 }, 1, new Set(['cen']))[0])]).toEqual([1, xy({ x: 550, y: 230 })]);
    expect(work.boxes).toBeLessThan(250);
    // 색인이 돌려준 것은 모두 훑은 것과 같다
    const all = piecesNear(doc, pk, 'BIG', { x: 500, y: 300 }, 1e6);
    expect(all.length).toBe(6000);
    const p = { x: 517, y: 218 };
    expect(piecesNear(doc, pk, 'BIG', p, 6).filter((x) => pieceNearest(x.pc, p).d <= 6).length).toBe(all.filter((x) => pieceNearest(x.pc, p).d <= 6).length);
  });

  it('조각이 많은 블록에 끝없는 선이 섞여도 찾는다', () => {
    const doc = newDoc();
    const inf = { ...line(0, 0, 0, 0), type: 'XLINE', base: P(0, -50), direction: P(1, 0) } as unknown as Entity;
    defineBlock(doc, 'B', [...Array.from({ length: 90 }, (_, i) => circle(i * 10, 0, 3)), inf]);
    add(doc, { ...insert('B', 0, 0, 1, 1, 90), handle: 'I' } as Entity);
    const pk = pickerOf(doc);
    expect(piecesNear(doc, pk, 'I', { x: 50, y: 4000 }, 1).map((x) => x.pc.k)).toEqual(['line']);
    expect(xy(findSnaps(doc, pk, { x: 50.2, y: 4000 }, 1, new Set(['tan']), null, { deferTan: true, deferTanLines: true })[0])).toBe(xy({ x: 50, y: 4000 }));
    expect(xy(findSnaps(doc, pk, { x: 3, y: 500 }, 1, new Set(['cen']))[0])).toBe(xy({ x: 0, y: 500 }));
  });
});

describe('숨긴 자르기 테두리($XCLIPFRAME 0)는', () => {
  /** 블록의 원은 (5, 5) 둘레의 작은 것이고, 경계는 40 × 30 */
  const scene = (frame: number, more: Partial<InsertEntity> = {}, off = false, edge: readonly [number, number, number, number] = [100, 200, 140, 230]) => {
    const doc = newDoc();
    defineBlock(doc, 'B', [circle(5, 5, 3)]);
    doc.header.set('$XCLIPFRAME', frame);
    let e = clip(doc, { ...insert('B', 100, 200), ...more, handle: 'F1' } as InsertEntity, edge);
    if (off) for (const op of enableXclipOps(doc, e, false)) { if (op.kind === 'modify') e = op.after as InsertEntity; else if (op.kind === 'object') doc.objects.set(op.key, op.after as never); }
    add(doc, line(0, 0, 10, 0), e);
    return { doc, e, pk: pickerOf(doc) };
  };

  it('그림의 상자 밖에서도 눌러 골라지고 걸침 창에 걸리지만, 스냅에는 걸리지 않는다', () => {
    const { doc, pk } = scene(0);
    expect([pk.pick(140.2, 215, 1), pk.pickAll(120, 229.8, 1), pk.pick(130, 215, 1), pk.pick(142, 215, 1)]).toEqual(['F1', ['F1'], null, null]);
    expect([pk.select([135, 210, 150, 220], true), pk.select([135, 210, 150, 220], false), pk.select([95, 195, 145, 235], false)]).toEqual([['F1'], [], ['F1']]);
    expect(findSnaps(doc, pk, { x: 140.2, y: 215 }, 1, new Set(['nea', 'end', 'mid']))).toEqual([]);
    // 보이는 그림은 전과 같이
    expect(pk.pick(108, 205, 1)).toBe('F1');
  });

  it('다중 삽입의 마지막 칸과 돌린 참조에서도 골라지고, 옮기면 새 자리에서만 골라진다', () => {
    const grid = scene(0, { columnCount: 3, rowCount: 2, columnSpacing: 100, rowSpacing: 80, rotation: Math.PI / 2 }, false, [70, 200, 100, 240]);
    // 90도 돌림: 칸 (2, 1)의 원점은 (100 − 80, 200 + 200), 경계의 먼 변은 y = 440
    expect([grid.pk.pick(10, 440, 1), grid.pk.pick(10, 445, 1)]).toEqual(['F1', null]);
    const { doc, e, pk } = scene(0);
    expect(pk.pick(140, 215, 1)).toBe('F1');
    const after = { ...e, insert: { ...e.insert, x: 500 } };
    doc.blocks.get(MODEL_SPACE)!.entities.splice(1, 1, after);
    doc.entityIndex.set('F1', after);
    pk.invalidate(['F1']);
    expect([pk.pick(140, 215, 1), pk.pick(540, 215, 1)]).toEqual([null, 'F1']);
  });

  it('보이는 테두리(2)는 전과 같고, 자르기를 끈 것은 골라지지 않는다', () => {
    expect(scene(2).pk.pick(140.2, 215, 1)).toBe('F1');
    expect(scene(0, {}, true).pk.pick(140.2, 215, 1)).toBeNull();
  });
});

describe('배치에서', () => {
  it('비튼 뷰포트 너머의 블록 안 원과 폴리선도 테두리로 잡힌다', () => {
    const doc = newDoc();
    defineBlock(doc, 'B', [circle(100, 50, 40), rect(200, 0, 300, 60)]);
    const e = { ...insert('B', 1000, 2000, 1.5, 0.8, 20), handle: 'I' } as InsertEntity;
    add(doc, e);
    const v: ViewportEntity = { ...newViewport([20, 20, 220, 170], { handle: 'V', id: 2, scale: 1 / 5, bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0 } }), viewTarget: P(1200, 2080), viewCenter: { x: 0, y: 0 }, twistAngle: 0.4 };
    const vx = viewportXf(doc, v);
    const [c, s] = [Math.cos(Math.PI / 9), Math.sin(Math.PI / 9)];
    const M = (x: number, y: number): Pt => ({ x: 1000 + c * x * 1.5 - s * y * 0.8, y: 2000 + s * x * 1.5 + c * y * 0.8 });
    const got = (x: number, y: number, kind: SnapKind) => viewportSnaps(doc, [vx], pickerOf(doc), new Map(), modelToPaperVp(vx, M(x, y)), 1, new Set([kind]), null, new Map())[0];
    expect(xy(got(140, 50, 'cen'))).toBe(xy(modelToPaperVp(vx, M(100, 50))));
    expect(got(140, 50, 'cen')?.on).toEqual([['I', (doc.blocks.get('B')!.entities[0] as Entity).handle]]);
    expect(xy(got(250, 0, 'gcen'))).toBe(xy(modelToPaperVp(vx, M(250, 30))));
  });
});

