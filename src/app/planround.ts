/**
 * 평면 치수(PLANDIM)의 굽은 벽(807차): 벽마다 반지름 하나와, 벽과 개구부의 끝에서 끝까지의 호 길이 치수를 만들고, 이미 있는 것과 견준다. 벽을 읽는 셈은 edit/plandim/rounds.ts.
 * AutoCAD의 DIMARC와 DIMRADIUS는 고른 호 하나에 치수 하나를 넣는다. 벽을 읽어 한꺼번에 넣는 것은 찾지 못했다: 규칙은 모두 정한 것이다.
 *  - 호 길이의 줄은 바깥 면에서 「첫 줄까지」의 1/3, 온 길이는 2/3에 놓는다: 곧은 벽의 첫 줄과 겹치지 않는다. 개구부가 없으면 온 길이는 넣지 않는다
 *  - 반지름이 1 m 아래이고 개구부가 없으면 둥근 모서리로 보고 반지름만 넣는다
 *  - 글은 다른 글에 걸리지 않는 자리를 찾아 놓는다. 다 걸리면 처음 자리다
 *  - 재는 점마다 그 면을 그린 호의 끝과 가운데에 이을 자리를 함께 준다(808차): 벽을 고치면 곧은 벽의 치수처럼 함께 바뀐다
 */
import type { CadDocument, DimensionEntity, Vec2 } from '../core/model';
import { tableKey } from '../core/model';
import { applyOverrides } from '../edit/annot/override';
import { createArcLengthDimension, createRadialDimension } from '../edit/dim/create';
import { generateDimensionGeometry } from '../edit/dim/generate';
import { type TextBox, measureText } from '../edit/dim/textbox';
import { readPlanMark } from '../edit/plandim/mark';
import type { Round } from '../edit/plandim/rounds';
import { withStyleOverrides } from './dimcmds';

/** 굽은 벽의 치수 하나. held 사람이 고친 치수가 그 자리에 있다 */
export interface RoundDraft {
  dim: DimensionEntity;
  state: 'new' | 'same' | 'held';
  /** 이을 자리들: 치수의 점 참조의 차례(edit/dim/assoc.ts assocKeys) */
  spots: RoundSpot[];
}
/** 재는 점 하나가 놓인 데: 호의 끝이나 호 위의 점이나 가운데. on = 그 호까지의 핸들들. 모르면 null */
export interface RoundSpot {
  at: 'end' | 'on' | 'center';
  on: readonly string[] | null;
}
export type Corners = readonly Vec2[];

/** 한자리를 잰 것으로 보는 거리(mm) */
const NEAR = 1;
const TAU = Math.PI * 2;
const dist = (p: Vec2, q: Vec2): number => Math.hypot(p.x - q.x, p.y - q.y);
const v3 = (p: Vec2): { x: number; y: number; z: number } => ({ x: p.x, y: p.y, z: 0 });
const on = (c: Vec2, r: number, a: number): Vec2 => ({ x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) });
/** 두 볼록한 네모가 겹치는지 */
function overlap(p: Corners, q: Corners): boolean {
  for (const own of [p, q])
    for (let i = 0; i < own.length; i++) {
      const [a, b] = [own[i]!, own[(i + 1) % own.length]!];
      const n = { x: a.y - b.y, y: b.x - a.x };
      const span = (l: Corners): [number, number] => l.reduce(([lo, hi], t) => ((v) => [Math.min(lo, v), Math.max(hi, v)] as [number, number])(t.x * n.x + t.y * n.y), [Infinity, -Infinity] as [number, number]);
      const [[p0, p1], [q0, q1]] = [span(p), span(q)];
      if (p1 <= q0 || q1 <= p0) return false;
    }
  return true;
}

interface Asked {
  doc: CadDocument;
  space: string;
  rounds: readonly Round[];
  mm: number;
  /** 도면 단위로 첫 줄까지 */
  first: number;
  /** 주석 스타일의 배율. 아니면 null */
  anno: number | null;
  /** 이미 놓인 글들. 놓은 글을 여기에 더한다 */
  taken: Corners[];
  /** 이 평면의 치수인지: 한 모형에 평면이 여럿이면 옆 평면에 넣은 것은 두고 본다. at = 잰 호 위의 점들 */
  mine: (d: DimensionEntity, at: readonly Vec2[]) => boolean;
}

export function roundDims({ doc, space, rounds, mm, first, anno, taken, mine }: Asked): { list: RoundDraft[]; stale: string[]; marked: number; hands: number } {
  const near = (p: Vec2, q: Vec2): boolean => dist(p, q) * mm <= NEAR;
  const had = (doc.blocks.get(tableKey(space))?.entities ?? []).flatMap((d) => {
    if (d.type !== 'DIMENSION') return [];
    const arc = d.subtype === 'ARC_DIMENSION';
    if ((!arc && (d.dimType & 7) !== 4) || !mine(d, arc ? [d.defPoint2, d.defPoint3] : [d.defPoint4])) return [];
    const mark = readPlanMark(doc, d);
    return [{ d, arc, c: arc ? (d.arc?.center ?? d.defPoint4) : d.defPoint, mark: mark?.slot === 'round' ? mark : null }];
  });
  const list: RoundDraft[] = [];
  const kept = new Set<DimensionEntity>();
  const boxOf = (d: DimensionEntity): Corners => {
    let box: TextBox = { w: 0, h: 0 } as TextBox;
    const g = generateDimensionGeometry(doc, anno === null ? d : applyOverrides({ ...d }, { 40: anno }), { measureText: (t, h, s) => (box = measureText(t, h, s)) });
    // 호의 기호는 글꼴마다 폭이 달라 조금 넉넉하게
    box = { ...box, w: 1.15 * box.w };
    const text = g.entities.find((e) => e.type === 'MTEXT' || e.type === 'TEXT');
    const a = text && 'rotation' in text && typeof text.rotation === 'number' ? text.rotation : 0;
    const [x, y] = [{ x: Math.cos(a), y: Math.sin(a) }, { x: -Math.sin(a), y: Math.cos(a) }];
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => ({ x: g.textMid.x + (i! * x.x * box.w + j! * y.x * box.h) / 2, y: g.textMid.y + (i! * x.y * box.w + j! * y.y * box.h) / 2 }));
  };
  const sizeOf = (c: Corners): { w: number; h: number } => ({ w: dist(c[0]!, c[1]!), h: dist(c[1]!, c[2]!) });
  /** 처음 자리의 글이 다른 글에 걸리거나 제 구간에 들지 않으면 자리들 가운데 빈 데로 */
  const settle = (d: DimensionEntity, spots: Iterable<DimensionEntity>, fits: boolean): DimensionEntity => {
    const own = boxOf(d);
    let put: [DimensionEntity, Corners] | null = null;
    if (fits && !taken.some((t) => overlap(t, own))) put = [d, own];
    else
      for (const to of spots) {
        const box = boxOf(to);
        if (taken.some((t) => overlap(t, box))) continue;
        put = [to, box];
        break;
      }
    put ??= [d, own];
    taken.push(put[1]);
    return put[0];
  };
  /** 글만 그 자리로: 치수선은 그대로 두고 지시선은 긋지 않는다(DIMTMOVE 2) */
  const textAt = (d: DimensionEntity, p: Vec2): DimensionEntity => ({ ...applyOverrides({ ...d }, { ...d.overrides, 279: 2 }), textMid: v3(p), dimType: d.dimType | 128 });
  const place = (d: DimensionEntity, spots: (box: { w: number; h: number }) => { at: Iterable<DimensionEntity>; fits: boolean }, same: (x: (typeof had)[number]) => boolean, level: (x: (typeof had)[number]) => boolean, busy: (x: (typeof had)[number]) => boolean, via: (p: Vec2) => RoundSpot): void => {
    withStyleOverrides(doc, d);
    // 우리가 넣은 것은 줄까지 맞아야 그대로다. 사람이 넣은 것은 어디에 놓였어도 같은 치수다
    const mate = had.find((x) => !kept.has(x.d) && same(x) && (!x.mark || x.mark.hand || level(x)));
    if (mate) {
      kept.add(mate.d);
      taken.push(boxOf(mate.d));
      list.push({ dim: d, state: 'same', spots: [] });
    } else if (had.some((x) => x.mark?.hand && !kept.has(x.d) && busy(x))) list.push({ dim: d, state: 'held', spots: [] });
    else {
      const { at, fits } = spots(sizeOf(boxOf(d)));
      const dim = settle(d, at, fits);
      const ends = (dim.subtype === 'ARC_DIMENSION' ? [dim.defPoint2, dim.defPoint3] : [dim.defPoint4]).map(via);
      list.push({ dim, state: 'new', spots: [...ends, { at: 'center', on: ends.find((x) => x.on)?.on ?? null }] });
    }
  };
  for (const { c, r, out, arcs, own: drawn } of rounds) {
    /** 그 점에서 끝나는 호, 없으면 그 점을 지나는 호 */
    const via = (p: Vec2): RoundSpot => {
      const a = Math.atan2(p.y - c.y, p.x - c.x);
      const off = (x: number, y: number): number => Math.abs(((((x - y + Math.PI) % TAU) + TAU) % TAU) - Math.PI);
      const end = drawn.find((x) => x.a1 - x.a0 < TAU - 1e-6 && Math.min(off(x.a0, a), off(x.a1, a)) * r * mm <= NEAR);
      return end ? { at: 'end', on: end.on } : { at: 'on', on: drawn.find((x) => (((a - x.a0) % TAU) + TAU) % TAU <= x.a1 - x.a0)?.on ?? null };
    };
    // 가운데 쪽에 놓을 자리가 없으면 바깥으로
    const side = out < 0 && r < 1.5 * first ? 1 : out;
    const lengths = (a0: number, a1: number, k: number): void => {
      const [R, long] = [r + side * k * first, (a1 - a0) * r];
      const [s, e] = [on(c, r, a0), on(c, r, a1)];
      const m = (a0 + a1) / 2;
      const d = createArcLengthDimension(doc, v3(c), r, a0, a1, v3(on(c, R, m)));
      place(
        d,
        ({ w, h }) => ({ fits: long * (R / r) > 1.25 * w, at: [1, 2, -1, 3, -2].flatMap((lv) => [0, 0.6, -0.6].map((t) => textAt(d, on(c, R + side * (lv > 0 ? (lv - 0.2) * 1.3 * h : lv * 1.3 * h), m + (t * w) / R)))) }),
        (x) => x.arc && near(x.c, c) && ((near(x.d.defPoint2, s) && near(x.d.defPoint3, e)) || (near(x.d.defPoint2, e) && near(x.d.defPoint3, s))),
        // 비켜 놓은 글은 벽을 따라가지 않는다: 벽이 바뀌어 제 줄에서 벗어났으면 다시 놓는다
        (x) => Math.abs(dist(x.d.defPoint, c) - R) * mm <= NEAR && !(x.d.dimType & 128 && x.mark?.went === 'size'),
        (x) => x.arc && near(x.c, c) && [x.d.defPoint2, x.d.defPoint3].some((p) => ((t) => t > 1e-6 && t < a1 - a0 - 1e-6)((((Math.atan2(p.y - c.y, p.x - c.x) - a0) % TAU) + TAU) % TAU)),
        via,
      );
    };
    const walls = arcs.filter((a) => !a.open);
    const [a0, a1] = [arcs[0]?.a0 ?? 0, arcs.at(-1)?.a1 ?? TAU];
    if (arcs.length > 1 || (arcs.length && r * mm > 999.5)) for (const a of arcs) lengths(a.a0, a.a1, 1 / 3);
    if (arcs.length > 1 && a1 - a0 < TAU - 1e-6) lengths(a0, a1, 2 / 3);
    // 반지름은 가장 긴 벽의 방 쪽에. 가운데는 호 길이의 글과 창에 가깝다
    const long = walls.reduce((m, a) => (a.a1 - a.a0 > m.a1 - m.a0 ? a : m), walls[0] ?? { a0: Math.PI / 4, a1: Math.PI / 4 });
    const angles = [0.35, 0.65, 0.2, 0.8, 0.5].map((t) => long.a0 + t * (long.a1 - long.a0));
    const radius = (a: number): DimensionEntity => createRadialDimension(doc, v3(c), r, a);
    /** 반지름을 그은 선의 방 쪽에. 글은 스타일이 선에서 띄우는 만큼 띄운다 */
    function* inward({ w, h }: { w: number; h: number }): Generator<DimensionEntity> {
      for (const k of [1, 2, 3, 5, 7])
        for (const a of angles) {
          const d = radius(a);
          withStyleOverrides(doc, d);
          const mid = boxOf(d).reduce((s, p) => ({ x: s.x + p.x / 4, y: s.y + p.y / 4 }), { x: 0, y: 0 });
          const lift = (mid.y - c.y) * Math.cos(a) - (mid.x - c.x) * Math.sin(a);
          const p = on(c, Math.max(r - side * (w / 2 + (2 * k + (side < 0 ? 3 : 0)) * h), 0.3 * r), a);
          yield textAt(d, { x: p.x - lift * Math.sin(a), y: p.y + lift * Math.cos(a) });
        }
    }
    place(
      radius(angles[0]!),
      (box) => ({ fits: false, at: inward(box) }),
      (x) => !x.arc && near(x.c, c) && Math.abs(dist(x.d.defPoint, x.d.defPoint4) - r) * mm <= NEAR && (!arcs.length || ((t) => t <= a1 - a0 + 1e-6)((((Math.atan2(x.d.defPoint4.y - c.y, x.d.defPoint4.x - c.x) - a0) % TAU) + TAU) % TAU)),
      (x) => !x.mark?.went || (r - dist(x.d.textMid, c)) * side > 0,
      (x) => !x.arc && near(x.c, c),
      via,
    );
  }
  const own = had.filter((x) => x.mark);
  return { list, stale: own.filter((x) => !x.mark!.hand && !kept.has(x.d)).map((x) => x.d.handle), marked: own.length, hands: own.filter((x) => x.mark!.hand).length };
}
