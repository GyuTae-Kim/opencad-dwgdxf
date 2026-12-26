/** 도면의 범례를 가린다(794차의 edit/takeoff.ts에서 나눔 — 804차): 여러 도면 수량(QTYSET)과 배관 · 배선 수량(RUNQTY)이 함께 쓴다. 기호의 보기를 센 것에 넣지 않으려는 것이다 */
import type { CadDocument, Entity, TextEntity } from '../core/model';
import { slotLines } from './annot/textslots';
import { blockDisplayName } from './extract';
import { trueShape } from './geom/placed';
import { entityBounds, insertionPoint } from './geom/query';
import { mayEnclose } from './inner';

type Pt = { x: number; y: number };
/** 범례의 제목. 「범례」 「기호 범례」 「LEGEND」 「SYMBOL LEGEND」처럼 짧은 글만 */
const LEGEND = /^[\s\[\]()<>【】「」.:：*-]*(?:(?:기호|심볼|심벌|도면|설비|전기|기계|조명|소방|배관)\s*)?(?:범례|LEGENDS?|凡例|图例|圖例|LEGENDE|ZEICHENERKLÄRUNG)[\s\[\]()<>【】「」.:：*-]*$|^(?:[A-Z]+\s+){1,2}LEGENDS?$/i;
/** 범례의 제목으로 적은 글인지 */
export const isLegendTitle = (text: string): boolean => LEGEND.test(text.trim());
const LEGEND_NAME = /범례|LEGEND|凡例|图例|圖例/i;

const within = (ring: readonly Pt[], p: Pt): boolean => {
  let on = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = [ring[i]!, ring[j]!];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) on = !on;
  }
  return on;
};
const cornersOf = (e: Entity): Pt[] | null => {
  if (!mayEnclose(e) || (e.type !== 'LWPOLYLINE' && e.type !== 'POLYLINE')) return null;
  const pieces = trueShape(e)?.plan ?? [];
  const pts = pieces.flatMap((p) => (p.k === 'line' ? [p.a] : []));
  return pts.length === pieces.length && pts.length >= 4 ? pts : null;
};
const spread = (pts: readonly Pt[]) => {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of pts) [x0, y0, x1, y1] = [Math.min(x0, p.x), Math.min(y0, p.y), Math.max(x1, p.x), Math.max(y1, p.y)];
  return { x0, y0, x1, y1, a: (x1 - x0) * (y1 - y0) };
};

/**
 * 공간 하나에서 범례 안의 맨 위 객체를 가린다. 범례 = 「범례」라고 적은 글이 든(또는 바로 아래에 있는) 가장 작은 닫힌 틀, 이름에 범례가 든 블록과 도면층.
 * drawn = 기호를 블록이 아니라 선과 동그라미로 그린 범례도 본다(804차): 틀 안에 글이 아닌 것이 둘은 있어야 한다
 * 틀이 그 공간의 3분의 1보다 넓거나, 안에 같은 블록이 셋 넘게 있으면 범례가 아니다: 도면의 테두리 안에 제목만 적은 것이다
 */
export function legendsIn(doc: CadDocument, list: readonly Entity[], drawn = false): { has: (e: Entity) => boolean; framed: number; loose: number } {
  const named = (e: Entity): boolean => LEGEND_NAME.test(e.layer) || (e.type === 'INSERT' && LEGEND_NAME.test(blockDisplayName(doc, e)));
  const heads = list.filter((e): e is TextEntity => (e.type === 'TEXT' || e.type === 'MTEXT') && LEGEND.test(slotLines((e as TextEntity).text, e.type === 'TEXT' ? 'text' : 'mtext').trim()));
  if (!heads.length) return { has: named, framed: 0, loose: 0 };
  const frames = list.flatMap((e) => ((ring) => (ring ? [{ e, ring, ...spread(ring) }] : []))(cornersOf(e))).sort((a, b) => a.a - b.a);
  const boxOf = (e: Entity): { minX: number; minY: number; maxX: number; maxY: number } | null => {
    try {
      const b = entityBounds(e, doc);
      return b && [b.minX, b.minY, b.maxX, b.maxY].every(Number.isFinite) ? b : null;
    } catch {
      return null;
    }
  };
  const seat = (e: Entity): Pt | null => (e.type === 'INSERT' ? insertionPoint(e) : ((b) => b && { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 })(boxOf(e)));
  const all = spread(list.flatMap((e) => ((b) => (b ? [{ x: b.minX, y: b.minY }, { x: b.maxX, y: b.maxY }] : []))(e.type === 'XLINE' || e.type === 'RAY' ? null : boxOf(e))));
  const found = new Set<(typeof frames)[number]>();
  let loose = 0;
  for (const t of heads) {
    const b = boxOf(t) ?? { minX: t.insert.x, maxX: t.insert.x, minY: t.insert.y, maxY: t.insert.y };
    const p = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
    const h = t.height || b.maxY - b.minY;
    const ok = (f: (typeof frames)[number]): boolean => {
      if (f.a * 3 > all.a) return false;
      const times = new Map<string, number>();
      for (const e of list)
        if (e.type === 'INSERT' && within(f.ring, e.insert)) {
          const n = (times.get(e.block) ?? 0) + 1;
          if (n > 3) return false;
          times.set(e.block, n);
        }
      return true;
    };
    // 틀 안에 든 제목이거나, 틀 바로 위에 적은 제목. 제목만 두른 작은 틀이면 그다음 것
    const holds = (f: (typeof frames)[number]): boolean => list.some((e) => e !== t && e !== f.e && e.type === 'INSERT' && within(f.ring, e.insert)) || (drawn && list.filter((e) => e !== f.e && e.type !== 'TEXT' && e.type !== 'MTEXT' && ((q) => !!q && within(f.ring, q))(seat(e))).length > 1);
    const f = frames.find((x) => within(x.ring, p) && holds(x) && ok(x)) ?? frames.find((x) => p.x >= x.x0 && p.x <= x.x1 && b.minY >= x.y1 - h && b.minY <= x.y1 + 3 * h && holds(x) && ok(x));
    if (f) found.add(f);
    else loose++;
  }
  const rings = [...found];
  const has = (e: Entity): boolean => {
    if (named(e) || rings.some((f) => f.e === e)) return true;
    const p = rings.length ? seat(e) : null;
    return !!p && rings.some((f) => p.x >= f.x0 && p.x <= f.x1 && p.y >= f.y0 && p.y <= f.y1 && within(f.ring, p));
  };
  return { has, framed: rings.length, loose };
}
