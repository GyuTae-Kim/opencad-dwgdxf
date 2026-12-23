/**
 * 766차: 다중 삽입(MINSERT)의 모든 칸에 거는 객체 스냅(표는 docs/CHANGELOG.md 766차 절). 전에는 끝점 · 중간점 · 중심처럼 블록 안에서 셈하는 점이 첫 칸에만 있었다.
 * 무작위 시험의 답은 소스의 셈을 쓰지 않고 칸마다 선과 원을 손으로 옮겨 구한다
 */
import { describe, expect, it } from 'vitest';
import { type Lattice, cellsNear } from '../../src/app/minsert';
import { Picker } from '../../src/app/pick';
import { findSnaps } from '../../src/app/snap';
import type { SnapKind } from '../../src/app/view';
import type { CadDocument, Entity, InsertEntity, UnderlayEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { pdfSnapGeo } from '../../src/edit/pdfsnap';
import { setXclipOps } from '../../src/edit/xclip';
import { apply, multiply, rotationZ, scaling, translation, withOcs, identity } from '../../src/geom/matrix';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { P, add, arc, circle, defineBlock, ellipse, insert, line, lw, newDoc, spline } from '../hatch/helpers';

type Q = [number, number];
const te = new TextEngine(null);
const text = (x: number, y: number, more = {}): Entity =>
  ({ ...entityDefaults(), type: 'TEXT', handle: 'T1', insert: P(x, y), height: 2, text: 'AB', rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, halign: 0, valign: 0, ...more }) as unknown as Entity;
const point = (x: number, y: number): Entity => ({ ...entityDefaults(), type: 'POINT', handle: 'P1', position: P(x, y) }) as unknown as Entity;
const array = (e: Entity, cols: number, rows: number, dx: number, dy: number, more: Partial<InsertEntity> = {}): InsertEntity => ({ ...e, columnCount: cols, rowCount: rows, columnSpacing: dx, rowSpacing: dy, ...more }) as InsertEntity;
const pickerOf = (doc: CadDocument, pages?: ReadonlyMap<string, readonly [number, number]>) => new Picker(doc, buildSpace(doc, MODEL_SPACE, { text: te, pdfPages: pages } as never).list.entities, te, MODEL_SPACE, pages);
/** 블록 좌표의 다각형으로 자른 참조 */
function clip(doc: CadDocument, e: InsertEntity, poly: readonly Q[], inverted: boolean): InsertEntity {
  let n = 0;
  let out = e;
  for (const op of setXclipOps(doc, e, MODEL_SPACE, poly.map(([x, y]) => ({ x, y })), () => `${e.handle}X${n++}`)) {
    if (op.kind === 'modify') out = op.after as InsertEntity;
    else if (op.kind === 'object') doc.objects.set(op.key, (op.after!.type === 'SPATIAL_FILTER' ? { ...op.after!, inverseBlockTransform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], ...(inverted ? { inverted } : {}) } : op.after!) as never);
  }
  return out;
}

describe('칸마다 같은 스냅', () => {
  const parts = () => [line(0, 0, 10, 0), line(5, -4, 5, 6), circle(20, 5, 4), arc(32, 5, 4, 0, 90), text(2, 12), point(12, 12), lw([[20, 12], [28, 12], [28, 16]]), ellipse(8, 20, 5, 0, 0.5), spline([[20, 20], [24, 26], [28, 18], [34, 22]])];
  const probes: [string, SnapKind, number, number, Q?][] = [
    ['선 끝점', 'end', 10, 0], ['선 중간점', 'mid', 5, 1], ['교차점', 'int', 5, 0], ['선 근처점', 'nea', 8, 0], ['선 수직', 'per', 8, 0, [8, 9]], ['원 중심', 'cen', 20, 5], ['원 사분점', 'qua', 24, 5],
    ['원 근처점', 'nea', 22.4, 8.2], ['호 끝점', 'end', 36, 5], ['호 중심', 'cen', 32, 5], ['글자 삽입점', 'ins', 2, 12], ['점 노드', 'nod', 12, 12], ['폴리선 끝점', 'end', 28, 16], ['타원 중심', 'cen', 8, 20],
    ['스플라인 끝점', 'end', 20, 20], ['가상 교차점', 'app', 5, 0],
  ];
  it.each([
    ['다중 삽입', () => array(insert('B', 100, 50), 4, 3, 50, 40), 100, 50],
    ['참조 안의 다중 삽입', (doc: CadDocument) => (defineBlock(doc, 'O', [array(insert('B', 7, 3), 4, 3, 50, 40)]), insert('O', 100, 50)), 107, 53],
    ['다중 삽입 안의 참조', (doc: CadDocument) => (defineBlock(doc, 'O', [insert('B', 7, 3)]), array(insert('O', 100, 50), 4, 3, 50, 40)), 107, 53],
  ] as [string, (doc: CadDocument) => Entity, number, number][])('%s', (_, make, x0, y0) => {
    const doc = newDoc();
    defineBlock(doc, 'B', parts());
    add(doc, make(doc));
    const pk = pickerOf(doc);
    const miss: string[] = [];
    for (const [label, kind, x, y, from] of probes)
      for (const [c, r] of [[0, 0], [1, 0], [0, 1], [3, 2]] as const) {
        const [ox, oy] = [x0 + c * 50, y0 + r * 40];
        const s = findSnaps(doc, pk, { x: ox + x + 0.02, y: oy + y + 0.01 }, 1, new Set([kind]), from ? { x: ox + from[0], y: oy + from[1] } : null)[0];
        // 근처점은 커서를 따라가므로 커서만큼 벗어날 수 있다
        if (!s || Math.hypot(s.x - ox - x, s.y - oy - y) > (kind === 'nea' ? 0.03 : 1e-9)) miss.push(`${label} (${c}, ${r})`);
      }
    expect(miss).toEqual([]);
  });

  it('끝없는 구성선이 함께 든 블록: 옆의 선은 어느 칸이든, 다중 삽입이 겹쳐도 잡힌다', () => {
    const doc = newDoc();
    const xline = { ...entityDefaults(), type: 'XLINE', handle: 'X1', base: P(0, 0), direction: P(0.6, 0.8) } as unknown as Entity;
    defineBlock(doc, 'B', [xline, line(20, 0, 30, 0)]);
    defineBlock(doc, 'O', [array(insert('B', 0, 0), 3, 2, 50, 40)]);
    add(doc, array(insert('O', 0, 0), 3, 1, 1000, 0));
    const pk = pickerOf(doc);
    for (let o = 0; o < 3; o++)
      for (let c = 0; c < 3; c++)
        for (let r = 0; r < 2; r++) {
          const [x, y] = [o * 1000 + c * 50 + 30, r * 40];
          const s = findSnaps(doc, pk, { x: x + 0.1, y: y + 0.1 }, 1, new Set(['end']))[0];
          expect(s && [s.x, s.y], `${o} ${c} ${r}`).toEqual([x, y]);
        }
  });

  it.each(['XLINE', 'RAY'])('%s가 함께 든 블록: 옆의 선 · 원 · 호는 구성선이 없을 때와 같은 답', (type) => {
    // 구성선의 끝없는 네모가 블록의 네모까지 끝없게 만들어, 칸을 가르는 조건이 없어지고 첫 칸이나 첫 행만 남았다
    const parts = () => [line(2, 2, 14, 6), circle(8, 10, 3), arc(20, 8, 5, 20, 200), line(4, 9, 16, 9)];
    const build = (withLine: boolean) => {
      const doc = newDoc();
      const inf = { ...entityDefaults(), type, handle: 'X1', base: P(500, -900), direction: P(0.6, 0.8) } as unknown as Entity;
      defineBlock(doc, 'B', [...(withLine ? [inf] : []), ...parts()]);
      defineBlock(doc, 'O', [array(insert('B', 0, 0), 3, 2, 30, 24)]);
      add(doc, array(insert('O', 5, 5, 1, 1, 25), 2, 3, 130, 80));
      return { doc, pk: pickerOf(doc) };
    };
    const [a, b] = [build(true), build(false)];
    const segs = b.pk.segmentsNear(100, 100, 1e4);
    let found = 0;
    for (let i = 0; i < segs.length; i += 28)
      for (const kind of ['end', 'mid', 'cen', 'qua', 'int', 'nea', 'per'] as const) {
        const p = { x: segs[i]! + 0.21, y: segs[i + 1]! - 0.13 };
        const [s, w] = [a, b].map(({ doc, pk }) => findSnaps(doc, pk, p, 0.8, new Set([kind]), { x: 0, y: 0 })[0]);
        if (w) found++;
        expect(s && [s.x.toFixed(6), s.y.toFixed(6)], `${kind} ${i}`).toEqual(w && [w.x.toFixed(6), w.y.toFixed(6)]);
      }
    expect(found).toBeGreaterThan(300);
  });

  it('기운 평면에 놓은 다중 삽입: 칸의 자리와 높이', () => {
    const doc = newDoc();
    defineBlock(doc, 'B', [line(0, 0, 10, 0)]);
    const e = add(doc, array(insert('B', 5, 5, 1, 1, 30), 3, 2, 20, 15, { extrusion: { x: 0.6, y: 0, z: 0.8 } }))[0] as InsertEntity;
    const M = multiply(withOcs(identity(), e.extrusion), multiply(translation(5, 5, 0), multiply(rotationZ(Math.PI / 6), translation(2 * 20, 15, 0))));
    const want = apply(M, 10, 0, 0);
    const s = findSnaps(doc, pickerOf(doc), { x: want.x + 0.1, y: want.y }, 1, new Set(['end']))[0]!;
    expect(Math.hypot(s.x - want.x, s.y - want.y, s.z! - want.z)).toBeLessThan(1e-9);
  });
});

describe('손으로 센 답과', () => {
  let seed = 7660;
  const roll = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const of = (a: number, b: number): number => a + (b - a) * roll();
  const int = (a: number, b: number): number => a + Math.floor(roll() * (b - a + 1));
  type Move = (p: Q) => Q;
  interface Ring { at: Q; r: number }
  interface Shape { seg?: [Q, Q]; ring?: Ring; quad?: Q[]; clips: { poly: Q[]; inv: boolean }[] }
  const inside = ([x, y]: Q, poly: Q[]): boolean => {
    let on = false;
    poly.forEach(([a, b], i) => {
      const [c, d] = poly[(i + 1) % poly.length]!;
      if (b > y !== d > y && x < a + ((y - b) * (c - a)) / (d - b)) on = !on;
    });
    return on;
  };
  const len = (a: Q, b: Q): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const between = (a: Q, b: Q, t: number): Q => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const param = (p: Q, [a, b]: [Q, Q]): number => Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / len(a, b) ** 2));
  const cross = ([a, b]: [Q, Q], [c, d]: [Q, Q]): Q | null => {
    const [rx, ry, sx, sy] = [b[0] - a[0], b[1] - a[1], d[0] - c[0], d[1] - c[1]];
    const k = rx * sy - ry * sx;
    const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / k;
    const u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / k;
    return t > 0 && t < 1 && u > 0 && u < 1 ? between(a, b, t) : null;
  };
  const ringCross = ({ at: [x, y], r }: Ring, [a, b]: [Q, Q]): Q[] => {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const [A, B, C] = [dx * dx + dy * dy, 2 * (dx * (a[0] - x) + dy * (a[1] - y)), (a[0] - x) ** 2 + (a[1] - y) ** 2 - r * r];
    const q = B * B - 4 * A * C;
    return q <= 0 ? [] : [-1, 1].map((s) => (-B + s * Math.sqrt(q)) / (2 * A)).filter((t) => t > 0 && t < 1).map((t) => between(a, b, t));
  };
  const edges = (poly: Q[]): [Q, Q][] => poly.map((a, i) => [a, poly[(i + 1) % poly.length]!]);
  const shown = (p: Q, s: Shape): boolean => s.clips.every((c) => inside(p, c.poly) !== c.inv);
  const edgeGap = (p: Q, s: Shape): number => Math.min(Infinity, ...s.clips.flatMap((c) => edges(c.poly).map((e) => len(p, between(...e, param(p, e))))));

  it('여러 겹 · 자르기 · 거울에서 아무 데나 놓은 커서', () => {
    const tally: Record<string, number> = {};
    const wrong: string[] = [];
    for (let n = 0; n < 50; n++) {
      const doc = newDoc();
      const base: Q = [of(-4, 4), of(-4, 4)];
      const lines = Array.from({ length: int(1, 3) }, (): [Q, Q] => [[of(0, 25), of(0, 18)], [of(0, 25), of(0, 18)]]);
      const rings = Array.from({ length: int(0, 2) }, (): Ring => ({ at: [of(4, 22), of(4, 15)], r: of(1.5, 7) }));
      defineBlock(doc, 'B', [...lines.map(([a, b]) => line(...a, ...b)), ...rings.map((c) => circle(...c.at, c.r))], P(...base));
      /** 다중 삽입 하나와, 그 칸마다 손으로 옮기는 셈 */
      const place = (name: string, [bx, by]: Q, wide: number): { e: InsertEntity; cells: Move[]; poly: { poly: Q[]; inv: boolean }[] } => {
        const [k, mx, my, rot, x, y, z] = [of(0.5, 1.5), roll() < 0.4 ? -1 : 1, roll() < 0.4 ? -1 : 1, roll() < 0.3 ? 0 : of(0, 360), of(-40, 40), of(-40, 40), roll() < 0.25 ? -1 : 1];
        const [cols, rows] = [int(1, 5), int(1, 4)];
        const [dx, dy] = [of(0.4, 1.6) * wide * (roll() < 0.3 ? -1 : 1), of(0.4, 1.6) * wide * (roll() < 0.3 ? -1 : 1)];
        const [c, s] = [Math.cos((rot * Math.PI) / 180), Math.sin((rot * Math.PI) / 180)];
        const cells: Move[] = [];
        for (let r = 0; r < rows; r++)
          for (let i = 0; i < cols; i++)
            cells.push(([u, v]) => {
              const [a, b] = [(u - bx) * k * mx + i * dx, (v - by) * k * my + r * dy];
              return [z * (x + c * a - s * b), y + s * a + c * b];
            });
        let e = array(insert(name, x, y, k * mx, k * my, rot), cols, rows, dx, dy, z < 0 ? { extrusion: P(0, 0, -1) } : {});
        const sides = int(3, 6);
        const [px, py, size] = [of(5, 20), of(4, 14), of(5, 18)];
        const poly = Array.from({ length: sides }, (_, i): Q => { const a = ((i + of(-0.3, 0.3)) / sides) * 2 * Math.PI; return [px + size * Math.cos(a), py + size * Math.sin(a)]; });
        const [on, inv] = [roll() < 0.6, roll() < 0.4];
        if (on) e = clip(doc, e, poly, inv);
        return { e, cells, poly: on ? [{ poly, inv }] : [] };
      };
      const inner = place('B', base, 25);
      const nested = roll() < 0.5;
      if (nested) defineBlock(doc, 'O', [inner.e], P(3, -2));
      const outer = nested ? place('O', [3, -2], 90) : null;
      add(doc, outer?.e ?? inner.e);
      doc.header.set('$XCLIPFRAME', 0);
      const shapes: Shape[] = [];
      for (const o of outer?.cells ?? [(p: Q) => p])
        for (const i of inner.cells) {
          const f: Move = (p) => o(i(p));
          const clips = [...inner.poly.map((c) => ({ ...c, poly: c.poly.map(f) })), ...(outer?.poly ?? []).map((c) => ({ ...c, poly: c.poly.map(o) }))];
          for (const [a, b] of lines) shapes.push({ seg: [f(a), f(b)], clips });
          for (const c of rings) { const at = f(c.at); shapes.push({ ring: { at, r: len(at, f([c.at[0] + c.r, c.at[1]])) }, quad: ([[1, 0], [-1, 0], [0, 1], [0, -1]] as Q[]).map(([u, v]) => f([c.at[0] + u * c.r, c.at[1] + v * c.r])), clips }); }
        }
      const all = shapes.flatMap((s) => s.seg ?? s.quad!);
      const [x0, x1, y0, y1] = [Math.min(...all.map((p) => p[0])), Math.max(...all.map((p) => p[0])), Math.min(...all.map((p) => p[1])), Math.max(...all.map((p) => p[1]))];
      const pk = pickerOf(doc);
      for (let m = 0; m < 30; m++) {
        // 반은 아무 데나, 반은 선 둘레
        const near = shapes[int(0, shapes.length - 1)]!;
        const on = near.seg ? between(...near.seg, roll()) : near.quad![int(0, 3)]!;
        const cur: Q = m % 2 ? [on[0] + of(-2, 2), on[1] + of(-2, 2)] : [of(x0, x1), of(y0, y1)];
        const ap = of(0.5, 5);
        const test = (kind: SnapKind, list: { p: Q; of: Shape[] }[], tol: number, cut = false): void => {
          const cand = list.map((c) => ({ ...c, d: len(c.p, cur) })).filter((c) => c.d < ap * 1.1).sort((a, b) => a.d - b.d);
          // 자르기 선이나 조준창 끝에 걸린 후보가 있으면 답이 갈린다
          if (cand.some((c) => Math.abs(c.d - ap) < 0.02 * ap || (!cut && c.of.some((s) => edgeGap(c.p, s) < 0.02)))) return void (tally['건너뜀'] = (tally['건너뜀'] ?? 0) + 1);
          const want = cand.find((c) => c.d <= ap && (cut || c.of.every((s) => shown(c.p, s))));
          const got = findSnaps(doc, pk, { x: cur[0], y: cur[1] }, ap, new Set([kind]))[0];
          const ok = want ? !!got && Math.abs(len([got.x, got.y], cur) - want.d) < tol : !got;
          tally[`${kind} ${want ? '있음' : '없음'}`] = (tally[`${kind} ${want ? '있음' : '없음'}`] ?? 0) + 1;
          if (!ok) wrong.push(`${n}/${m} ${kind} ${JSON.stringify(want?.d)} ${JSON.stringify(got)}`);
        };
        const segs = shapes.filter((s) => s.seg);
        test('end', segs.flatMap((s) => s.seg!.map((p) => ({ p, of: [s] }))), 1e-7);
        test('mid', segs.map((s) => ({ p: between(...s.seg!, 0.5), of: [s] })), 1e-7);
        test('qua', shapes.flatMap((s) => (s.quad ?? []).map((p) => ({ p, of: [s] }))), 1e-7);
        // 커서 둘레의 것만 서로 만나 본다
        const close = shapes.filter((s) => (s.seg ? len(cur, between(...s.seg, param(cur, s.seg))) : Math.abs(len(cur, s.ring!.at) - s.ring!.r)) < ap * 1.1);
        const meets = close.flatMap((a, i) => close.slice(i + 1).flatMap((b) => {
          if (a.seg && b.seg) { const q = cross(a.seg, b.seg); return q ? [{ p: q, of: [a, b] }] : []; }
          if (a.seg || b.seg) return ringCross((a.ring ?? b.ring)!, (a.seg ?? b.seg)!).map((p) => ({ p, of: [a, b] }));
          const [{ at: [x, y], r }, { at: [u, v], r: q }] = [a.ring!, b.ring!];
          const d = Math.hypot(u - x, v - y);
          if (d >= r + q || d <= Math.abs(r - q)) return [];
          const w = (r * r - q * q + d * d) / (2 * d);
          const h = Math.sqrt(r * r - w * w);
          return [-1, 1].map((g) => ({ p: [x + (w * (u - x) - g * h * (v - y)) / d, y + (w * (v - y) + g * h * (u - x)) / d] as Q, of: [a, b] }));
        }));
        test('int', meets, 1e-6);
        // 근처점: 가장 가까운 점이 잘렸으면 자르기 선과 만나는 곳들 가운데서
        const nears = close.flatMap((s) => {
          const p = s.seg ? between(...s.seg, param(cur, s.seg)) : between(s.ring!.at, cur, s.ring!.r / len(cur, s.ring!.at));
          if (edgeGap(p, s) > 0.02 && shown(p, s)) return [{ p, of: [s] }];
          const cuts = s.clips.flatMap((c, i) => edges(c.poly).flatMap((e) => (s.seg ? [cross(s.seg, e)] : ringCross(s.ring!, e)).filter((q): q is Q => !!q && s.clips.every((o, j) => j === i || inside(q, o.poly) !== o.inv))));
          return [...cuts, ...(s.seg ?? []).filter((q) => shown(q, s)), ...(shown(p, s) ? [p] : [])].map((q) => ({ p: q, of: [s] }));
        });
        test('nea', nears, 0.02, true);
      }
    }
    expect(wrong).toEqual([]);
    for (const k of ['end 있음', 'end 없음', 'mid 있음', 'qua 있음', 'int 있음', 'nea 있음', 'nea 없음']) expect(tally[k], k).toBeGreaterThan(40);
  }, 30000);
});

describe('측량 좌표', () => {
  // 커서 좌표의 250만분의 1(400만이면 1)까지 어긋날 수 있다고 보아, 그보다 가까운 옆 선의 조각으로 셈했다
  it.each([['원점', 0, 0], ['측량 좌표', 512345.678, 4123456.789]] as const)('%s: 0.2 떨어진 나란한 선과 원에서 겨눈 것이 잡힌다', (_, X, Y) => {
    const make: [string, (doc: CadDocument) => Entity][] = [
      ['블록', (doc) => (defineBlock(doc, 'W', [line(0, 0, 10, 0), line(0, 0.2, 10, 0.2), line(5, -1, 5, 1), circle(20, 0, 5), circle(20, 0, 5.2), line(12, 0, 28, 0)]), insert('W', X, Y))],
      ['다중 삽입', (doc) => (defineBlock(doc, 'W', [line(0, 0, 10, 0), line(0, 0.2, 10, 0.2), line(5, -1, 5, 1), circle(20, 0, 5), circle(20, 0, 5.2), line(12, 0, 28, 0)]), array(insert('W', X - 100, Y - 40), 3, 2, 100, 40))],
    ];
    const probes: [SnapKind, Q, Q][] = [
      ['nea', [3, 0.21], [3, 0.2]], ['nea', [3, 0.01], [3, 0]], ['int', [5.01, 0.21], [5, 0.2]], ['int', [5.01, 0.01], [5, 0]], ['per', [3, 0.21], [3, 0.2]], ['per', [3, 0.01], [3, 0]],
      ['int', [25.21, 0.01], [25.2, 0]], ['int', [25.01, 0.01], [25, 0]], ['nea', [20, 5.21], [20, 5.2]], ['nea', [20, 5.01], [20, 5]],
    ];
    for (const [name, of] of make) {
      const doc = newDoc();
      add(doc, of(doc));
      const pk = pickerOf(doc);
      const got = probes.map(([kind, [x, y]]) => { const s = findSnaps(doc, pk, { x: X + x, y: Y + y }, 0.05, new Set([kind]), { x: X + 3, y: Y + 9 })[0]; return s ? [+(s.x - X).toFixed(4), +(s.y - Y).toFixed(4)] : null; });
      expect(got, name).toEqual(probes.map((q) => q[2]));
    }
    const doc = newDoc();
    add(doc, lw([[X, Y], [X + 10, Y], [X + 10, Y + 0.2], [X, Y + 0.2]], true));
    const s = findSnaps(doc, pickerOf(doc), { x: X + 3, y: Y + 0.21 }, 0.05, new Set(['nea']))[0];
    expect(s && +(s.y - Y).toFixed(4)).toBe(0.2);
  });
});

describe('칸 번호 풀기', () => {
  let seed = 91;
  const roll = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const of = (a: number, b: number): number => a + (b - a) * roll();
  const key = (s: { x: number; y: number }): string => `${s.x.toFixed(6)},${s.y.toFixed(6)}`;
  it('네모에 닿는 칸을 하나도 빠뜨리지 않는다', () => {
    let some = 0;
    for (let n = 0; n < 400; n++) {
      const step = () => ({ x: roll() < 0.2 ? 0 : of(-20, 20), y: roll() < 0.2 ? 0 : of(-20, 20), z: of(-5, 5) });
      const g: Lattice = { cols: 1 + Math.floor(of(0, 12)), rows: 1 + Math.floor(of(0, 12)), col: step(), row: step() };
      const [x, y, w, h] = [of(-20, 20), of(-20, 20), of(0, 15), of(0, 15)];
      const box = { minX: x, minY: y, maxX: x + w, maxY: y + h };
      const [p, reach] = [{ x: of(-60, 60), y: of(-60, 60) }, of(0.5, 12)];
      const got = new Set(cellsNear(g, { box }, p, reach).map(key));
      for (let c = 0; c < g.cols; c++)
        for (let r = 0; r < g.rows; r++) {
          const s = { x: c * g.col.x + r * g.row.x, y: c * g.col.y + r * g.row.y };
          const hit = x + s.x <= p.x + reach && x + w + s.x >= p.x - reach && y + s.y <= p.y + reach && y + h + s.y >= p.y - reach;
          if (hit) some++;
          if (hit && !got.has(key(s))) throw new Error(`${n}: (${c}, ${r})`);
        }
      expect(got.size).toBeLessThanOrEqual(g.cols * g.rows);
    }
    expect(some).toBeGreaterThan(200);
  });
  it('백만 칸에서도 둘레의 칸만, 무한한 선은 지나는 칸만', () => {
    const g: Lattice = { cols: 1000, rows: 1000, col: { x: 6, y: 8, z: 0 }, row: { x: -8, y: 6, z: 0 } };
    const at = { x: 700 * 6 - 300 * 8, y: 700 * 8 + 300 * 6 };
    expect(cellsNear(g, { box: { minX: 0, minY: 0, maxX: 0, maxY: 0 } }, at, 1)).toEqual([{ x: at.x, y: at.y, z: 0 }]);
    const inf = { minX: -Infinity, minY: -Infinity, maxX: Infinity, maxY: Infinity };
    const hits = cellsNear(g, { box: inf, line: [{ x: 0, y: 0 }, { x: 6, y: 8 }] }, at, 1);
    // 열 쪽으로 뻗은 선은 같은 행의 칸마다 같은 자리에 겹친다
    expect(new Set(hits.map((s) => (s.x * 8 - s.y * 6) / -100))).toEqual(new Set([300]));
  });
});

describe('블록 안의 밑그림 · 자르기 · 속성', () => {
  it('다중 삽입 안의 PDF 밑그림: 어느 칸이든, 잘린 칸에서는 보이는 것만', () => {
    const doc = newDoc();
    doc.objects.set('D1', { type: 'PDFDEFINITION', handle: 'D1', fileName: 'Sheet.pdf', name: '1' } as never);
    const sheet = { ...entityDefaults(), handle: 'U1', type: 'PDFUNDERLAY', definition: 'D1', insert: P(0, 0), scale: P(10, 10, 1), rotation: 0, flags: 2, contrast: 100, fade: 0, clipBoundary: [] } as UnderlayEntity as Entity;
    defineBlock(doc, 'B', [sheet]);
    // 쪽 (0.5, 0.5) → (3, 0.5)의 선 하나: 블록에서 (5, 5) → (30, 5). 자르기는 x ≤ 20
    const geo = pdfSnapGeo({ originX: 0, originY: 0, width: 288, height: 216, shapes: [{ stroke: true, fill: false, strokeRgb: 0, fillRgb: 0, width: 1, subpaths: [{ x0: 36, y0: 36, segs: [{ k: 'L', x: 216, y: 36 }], closed: false }] }], texts: [], skipped: { images: 0, patterns: 0, unreadable: 0, invisible: 0, off: 0, white: 0 } } as never);
    const pages = new Map([['pdf:sheet.pdf#1', [4, 3] as const]]);
    add(doc, array(insert('B', 0, 0), 3, 2, 60, 50), clip(doc, array(insert('B', 0, 200), 3, 2, 60, 50), [[-1, -1], [20, -1], [20, 40], [-1, 40]], false));
    const pk = pickerOf(doc, pages);
    pk.underlays = () => () => ({ geo, size: [4, 3] });
    const at = (kind: SnapKind, x: number, y: number) => { const s = findSnaps(doc, pk, { x: x + 0.2, y: y + 0.1 }, 1, new Set([kind]))[0]; return s ? [+s.x.toFixed(6), +s.y.toFixed(6)] : null; };
    for (const [c, r] of [[0, 0], [2, 0], [1, 1]] as const) {
      const [x, y] = [c * 60, r * 50];
      expect([at('end', x + 5, y + 5), at('end', x + 30, y + 5), at('mid', x + 17.5, y + 5), at('nea', x + 25, y + 5)]).toEqual([[x + 5, y + 5], [x + 30, y + 5], [x + 17.5, y + 5], [x + 25.2, y + 5]]);
      expect([at('end', x + 5, y + 205), at('end', x + 30, y + 205), at('mid', x + 17.5, y + 205), at('nea', x + 25, y + 205)]).toEqual([[x + 5, y + 205], null, [x + 17.5, y + 205], null]);
    }
  });

  it('기운 참조가 겹친 자르기: 그려진 끝점만 잡힌다', () => {
    // 자르기 경계의 높이를 버려, 두 겹이 다 기울면 스냅의 경계가 그려진 경계에서 벗어났다
    let [seen, hidden] = [0, 0];
    for (let n = 0; n < 12; n++) {
      const doc = newDoc();
      const lines: [Q, Q][] = Array.from({ length: 14 }, (_, i) => [[(i % 7) * 5, i < 7 ? 2 : 12], [(i % 7) * 5 + 2, i < 7 ? 6 : 17]]);
      defineBlock(doc, 'B', lines.map(([a, b]) => line(...a, ...b)));
      const tilt = (k: number) => { const [x, y] = [0.6 * Math.cos(n + k), 0.6 * Math.sin(n + k)]; return { x, y, z: 0.8 }; };
      const e = clip(doc, { ...insert('B', 10, 5, 1, 1, 20 * n), extrusion: tilt(0) } as InsertEntity, [[4, 0], [23, 3], [27, 15], [8, 14]], n % 2 === 1);
      defineBlock(doc, 'O', [e]);
      const o = add(doc, { ...insert('O', -4, 8, 1, 1, 33 * n), extrusion: tilt(2) } as InsertEntity)[0] as InsertEntity;
      doc.header.set('$XCLIPFRAME', 0);
      const pk = pickerOf(doc);
      const own = (i: InsertEntity) => multiply(withOcs(identity(), i.extrusion), multiply(translation(i.insert.x, i.insert.y, 0), multiply(rotationZ(i.rotation), scaling(1, 1, 1))));
      const M = multiply(own(o), own(e));
      for (const q of lines.flat()) {
        const w = apply(M, q[0], q[1], 0);
        const drawn = pk.segmentsNear(w.x, w.y, 1e-3).length > 0;
        const s = findSnaps(doc, pk, w, 1e-3, new Set(['end']))[0];
        expect(!!s, `${n} ${q}`).toBe(drawn);
        if (drawn) seen++;
        else hidden++;
      }
    }
    expect(Math.min(seen, hidden)).toBeGreaterThan(80);
  });

  it('보이지 않는 속성의 삽입점은 잡지 않고, 블록 안의 상수 속성은 잡는다', () => {
    const doc = newDoc();
    const att = (type: string, x: number, attFlags: number) => text(x, 30, { type, tag: 'A', attFlags, handle: `A${x}` });
    defineBlock(doc, 'B', [line(0, 0, 60, 60), att('ATTDEF', 40, 2), att('ATTDEF', 45, 3), att('ATTDEF', 50, 0)]);
    add(doc, { ...insert('B', 0, 0), attribs: [att('ATTRIB', 10, 0), att('ATTRIB', 20, 1)] } as Entity);
    const seen = (mode?: number) => {
      if (mode !== undefined) doc.header.set('$ATTMODE', mode);
      const pk = pickerOf(doc);
      return [10, 20, 40, 45, 50].filter((x) => findSnaps(doc, pk, { x, y: 30 }, 0.5, new Set(['ins'])).length);
    };
    // 상수가 아닌 속성 정의(50)는 블록 안에서 그리지 않는다
    expect([seen(), seen(0), seen(1), seen(2)]).toEqual([[10, 40], [], [10, 40], [10, 20, 40, 45]]);
  });
});
