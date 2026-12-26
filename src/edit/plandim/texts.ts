/**
 * 줄지은 치수의 글이 서로 겹치지 않게 놓는다(PLANDIM — 802차). 규칙은 모두 정한 것이다.
 *  - 이미 놓인 치수의 글은 지금 있는 자리 그대로다. 새로 놓는 글이 그것을 피한다
 *  - 보조선 사이에 드는 글은 스타일이 정한 자리에 둔다. 이미 놓인 글에 걸리면 비킨다
 *  - 들지 않는 글은 제 구간의 가운데에 두되, 옆의 글에 걸리면 치수선의 바깥쪽과 안쪽으로 한 줄씩 비킨다. 지시선은 긋지 않는다(DIMTMOVE 2)
 */
import type { CadDocument, DimensionEntity, Vec2 } from '../../core/model';
import { applyOverrides } from '../annot/override';
import { generateDimensionGeometry } from '../dim/generate';
import { type TextBox, measureText } from '../dim/textbox';
import { dimVars } from '../dim/vars';

/** 재는 방향(u)과 그 직각(v)으로 잰 글의 상자 */
export interface TextSpot {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}
export const meets = (a: TextSpot, b: TextSpot, pad = 0): boolean => a.u0 < b.u1 - pad && b.u0 < a.u1 - pad && a.v0 < b.v1 - pad && b.v0 < a.v1 - pad;

const along = (r: number, p: Vec2): Vec2 => ({ x: p.x * Math.cos(r) + p.y * Math.sin(r), y: p.y * Math.cos(r) - p.x * Math.sin(r) });
const off = (r: number, p: Vec2): Vec2 => ({ x: p.x * Math.cos(r) - p.y * Math.sin(r), y: p.x * Math.sin(r) + p.y * Math.cos(r) });

/** scaled = 주석 스타일이면 지금 주석 축척을 입힌 치수: 글의 크기는 도면에 놓일 때의 것으로 잰다 */
const scaled = (d: DimensionEntity, k: number | null): DimensionEntity => (k === null ? d : applyOverrides({ ...d }, { 40: k }));
export function textSpot(doc: CadDocument, d: DimensionEntity, k: number | null): { at: Vec2; mid: Vec2; box: TextBox; spot: TextSpot } {
  let box: TextBox = { w: 0, h: 0 } as TextBox;
  const g = generateDimensionGeometry(doc, scaled(d, k), { measureText: (t, h, s) => (box = measureText(t, h, s)) });
  const at = along(d.rotation, g.textMid);
  return { at, mid: g.textMid, box, spot: { u0: at.x - box.w / 2, u1: at.x + box.w / 2, v0: at.y - box.h / 2, v1: at.y + box.h / 2 } };
}

/** 이미 놓인 치수의 글이 차지한 자리. r = 가로로 재는 방향, flat = 가로로 재는 치수인지 */
export function laidText(doc: CadDocument, d: DimensionEntity, k: number | null, r: number, flat: boolean): TextSpot {
  const { mid, box } = textSpot(doc, d, k);
  const c = along(r, mid);
  const [w, h] = flat ? [box.w, box.h] : [box.h, box.w];
  return { u0: c.x - w / 2, u1: c.x + w / 2, v0: c.y - h / 2, v1: c.y + h / 2 };
}

interface Own {
  d: DimensionEntity;
  mid: number;
  span: number;
  line: number;
  at: Vec2;
  box: TextBox;
}
function measured(doc: CadDocument, d: DimensionEntity, k: number | null): Own {
  const [p, q] = [along(d.rotation, d.defPoint2), along(d.rotation, d.defPoint3)];
  const { box, at } = textSpot(doc, d, k);
  return { d, mid: (p.x + q.x) / 2, span: Math.abs(p.x - q.x), line: along(d.rotation, d.defPoint).y, box, at };
}
const spotOf = (x: Own, u: number, v: number): TextSpot => ({ u0: u - x.box.w / 2, u1: u + x.box.w / 2, v0: v - x.box.h / 2, v1: v + x.box.h / 2 });
/** 글을 그 자리에 둔다. 치수선은 그대로이고 지시선은 긋지 않는다 */
function set({ d }: Own, u: number, v: number): void {
  const p = off(d.rotation, { x: u, y: v });
  Object.assign(d, applyOverrides(d, { 279: 2 }), { textMid: { x: p.x, y: p.y, z: 0 }, dimType: d.dimType | 128 });
}

/**
 * 한 쪽의 줄들. out = 바깥쪽이 재는 방향의 왼쪽(위)인지 오른쪽(아래)인지, taken = 이미 놓인 글(여기에 더한다), fresh = 새로 놓을 것인지(아닌 것은 줄의 높이를 아는 데만 쓴다). 비켜 놓은 수를 답한다
 */
export function spreadTexts(doc: CadDocument, rows: readonly (readonly DimensionEntity[])[], out: 1 | -1, k: number | null, taken: TextSpot[], fresh: (d: DimensionEntity) => boolean = () => true): number {
  const first = rows.find((r) => r.length)?.[0];
  if (!first) return 0;
  const v = dimVars(doc, scaled(first, k));
  const [gap, high] = [v.gap || 0.25 * v.txt, v.txt];
  const own = rows.map((row) => row.map((d) => measured(doc, d, k)));
  const step = high + gap;
  const fits = (x: Own): boolean => x.box.w + 2 * gap <= x.span;
  // 드는 글은 스타일이 놓는 자리 그대로다: 모든 줄의 것을 먼저 놓는다. 도면에 이미 놓인 글에 걸리는 것만 비킨다
  const before = [...taken];
  const still = new Set(own.flat().filter((x) => fresh(x.d) && fits(x) && !before.some((t) => meets(spotOf(x, x.at.x, x.at.y), t, -0.3 * high))));
  for (const x of still) taken.push(spotOf(x, x.at.x, x.at.y));
  let moved = 0;
  for (const row of own) {
    // 스타일이 글을 치수선 위에 두면 그 높이, 가운데에 두면 0
    const lift = row.map((x) => x.at.y - x.line).sort((a, b) => a - b)[row.length >> 1] ?? 0;
    const base = lift || out * (high / 2 + gap);
    // 바깥쪽 자리들은 보조선에 걸리지 않는다. 스타일의 자리가 바깥쪽이면 거기부터
    const outer = Array.from({ length: 4 }, (_, i) => out * (Math.abs(base) + i * step));
    const inner = Array.from({ length: 3 }, (_, i) => -out * (Math.abs(base) + i * step));
    const order = Math.sign(base) === out ? [outer[0]!, outer[1]!, inner[0]!, outer[2]!, inner[1]!, outer[3]!, inner[2]!] : [inner[0]!, outer[0]!, outer[1]!, inner[1]!, outer[2]!, inner[2]!, outer[3]!];
    for (const x of row) {
      if (!fresh(x.d) || still.has(x)) continue;
      // 제 구간의 가운데가 먼저이고, 다 찼으면 옆으로 조금 민다
      const shifts = [0, 0.35, -0.35, 0.7, -0.7].map((t) => t * x.box.w);
      const [u, lv] = shifts.flatMap((t) => order.map((q) => [x.mid + t, q] as const)).find(([m, q]) => !taken.some((t) => meets(spotOf(x, m, x.line + q), t, -0.3 * high))) ?? [x.mid, order[0]!];
      taken.push(spotOf(x, u, x.line + lv));
      set(x, u, x.line + lv);
      moved++;
    }
  }
  return moved;
}

/** 방 안의 치수 하나: 글이 다른 글(taken)에 걸리면 치수선을 따라, 그래도 안 되면 줄의 건너편으로 옮긴다. 옮겼으면 참 */
export function slideText(doc: CadDocument, d: DimensionEntity, k: number | null, taken: TextSpot[]): boolean {
  const x = measured(doc, d, k);
  const free = (u: number, v: number): boolean => !taken.some((t) => meets(spotOf(x, u, v), t, -0.3 * x.box.h));
  let put: [number, number] = [x.at.x, x.at.y];
  const room = Math.max(0, (x.span - x.box.w) / 2 - 0.3 * x.box.h);
  if (!free(...put)) {
    // 보조선 사이에서 밀어 보고, 그래도 걸리면 보조선 밖으로 낸다
    const beyond = (x.span + x.box.w) / 2 + 0.4 * x.box.h;
    const steps = [...Array.from({ length: 13 }, (_, i) => ((i + 1) >> 1) * (i % 2 ? 1 : -1) * (room / 6)), 0.35 * x.box.w, -0.35 * x.box.w, beyond, -beyond];
    const lift = x.at.y - x.line || 0.75 * x.box.h;
    // 치수선의 위와 아래, 그래도 안 되면 한 줄씩 더 떨어진 데
    const found = [1, -1, 2, -2, 3, -3].map((i) => x.line + Math.sign(i) * (Math.abs(lift) + (Math.abs(i) - 1) * 1.25 * x.box.h) * Math.sign(lift)).flatMap((v) => steps.map((s): [number, number] => [x.mid + s, v])).find((q) => free(...q));
    if (found) {
      put = found;
      set(x, ...put);
    }
  }
  taken.push(spotOf(x, ...put));
  return put[0] !== x.at.x || put[1] !== x.at.y;
}
