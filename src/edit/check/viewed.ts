/**
 * 뷰포트에 모형이 보이는지(여러 도면 점검 — 793차). 그리지 않고, 보이는 네모를 모형으로 옮겨 객체와 만나는지 본다.
 * 큰 테두리 안의 빈 곳을 보는 뷰포트를 가리려고 선은 상자가 아니라 지나는 길로 본다. 글 · 그림 · 채운 면은 상자로 본다
 *  - 일의 양: 뷰포트의 수 × 객체의 수. 상자는 객체마다 한 번만 재고, 보이는 것을 하나 찾으면 그친다
 */
import type { CadDocument, Entity, HatchEntity, ViewportEntity } from '../../core/model';
import { MODEL_SPACE, tableKey } from '../../core/model';
import { affApply, affInv } from '../geom/math';
import { hatchPathPieces } from '../geom/bpoly';
import { flattenPath, flattenPiece } from '../geom/curve';
import { entityPath } from '../geom/path';
import { entityBounds } from '../geom/query';
import { isShown } from '../nested';
import type { Box } from '../compare/sets';
import { paperToModel } from '../viewtools/vpsync';
import { placementMatrix } from '../viewtools/xcompare';
import { planView } from '../dim/viewlink';

interface P {
  x: number;
  y: number;
}
/** 볼록한 네 귀. 도는 쪽은 상관없다 */
type Quad = readonly P[];

const side = (a: P, b: P, p: P): number => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
function inside(q: Quad, p: P): boolean {
  let [plus, minus] = [false, false];
  for (let i = 0; i < q.length; i++) {
    const s = side(q[i]!, q[(i + 1) % q.length]!, p);
    if (s > 0) plus = true;
    if (s < 0) minus = true;
  }
  return !(plus && minus);
}
const cuts = (a: P, b: P, c: P, d: P): boolean => side(a, b, c) * side(a, b, d) <= 0 && side(c, d, a) * side(c, d, b) <= 0;
const through = (q: Quad, a: P, b: P): boolean => inside(q, a) || inside(q, b) || q.some((c, i) => cuts(a, b, c, q[(i + 1) % q.length]!));
const passes = (q: Quad, pts: readonly P[]): boolean => (pts.length === 1 ? inside(q, pts[0]!) : pts.some((p, i) => i > 0 && through(q, pts[i - 1]!, p)));

function boxMeets(q: Quad, b: Box): boolean {
  const c = [{ x: b.minX, y: b.minY }, { x: b.maxX, y: b.minY }, { x: b.maxX, y: b.maxY }, { x: b.minX, y: b.maxY }];
  const [xs, ys] = [q.map((p) => p.x), q.map((p) => p.y)];
  if (xs.every((x) => x < b.minX) || xs.every((x) => x > b.maxX) || ys.every((y) => y < b.minY) || ys.every((y) => y > b.maxY)) return false;
  return c.some((p) => inside(q, p)) || q.some((p) => p.x >= b.minX && p.x <= b.maxX && p.y >= b.minY && p.y <= b.maxY) || passes(q, [...c, c[0]!]);
}

export class ModelViews {
  private readonly boxes = new Map<Entity, Box | null>();
  constructor(private readonly doc: CadDocument) {}

  /** 보이는 것이 있는지. 입체로 보거나, 파일을 찾지 못한 외부 참조가 있어 알 수 없으면 null */
  shows(v: ViewportEntity): boolean | null {
    if (!planView(v)) return null;
    const quad = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([x, y]) => paperToModel(v, { x: v.center.x + (x * v.width) / 2, y: v.center.y + (y * v.height) / 2 }));
    const frozen = new Set(v.frozenLayers.map(tableKey));
    const w = { frozen, blind: false, tol: Math.hypot(quad[2]!.x - quad[0]!.x, quad[2]!.y - quad[0]!.y) / 2000 };
    const seen = this.walk(this.doc.blocks.get(MODEL_SPACE)?.entities ?? [], quad, w, 0);
    return seen || (w.blind ? null : false);
  }

  private box(e: Entity): Box | null {
    let b = this.boxes.get(e);
    if (b === undefined) {
      try {
        b = entityBounds(e, this.doc);
      } catch {
        b = null;
      }
      this.boxes.set(e, b);
    }
    return b;
  }

  private walk(list: readonly Entity[], q: Quad, w: { frozen: ReadonlySet<string>; blind: boolean; tol: number }, depth: number): boolean {
    for (const e of list) {
      const key = tableKey(e.layer);
      if (e.type === 'VIEWPORT' || e.type === 'ATTDEF' || !isShown(this.doc, e, depth > 0) || (w.frozen.has(key) && !(depth && key === '0'))) continue;
      if (e.type === 'INSERT') {
        const def = this.doc.blocks.get(tableKey(e.block));
        if (def && def.flags & 4 && !def.entities.length) {
          w.blind = true;
          continue;
        }
        const b = this.box(e);
        if (!b || !boxMeets(q, b)) continue;
        const back = def && e.rowCount <= 1 && e.columnCount <= 1 && depth < 32 ? affInv(placementMatrix(def.basePoint, e)) : null;
        if (!back) return true;
        const k = Math.sqrt(Math.abs(back[0] * back[3] - back[1] * back[2]));
        const inner = { ...w, tol: w.tol * k };
        if (this.walk(def!.entities, q.map((p) => affApply(back, p)), inner, depth + 1) || e.attribs.some((a) => !(a.attFlags & 1) && this.meets(a, q, w.tol))) return true;
        w.blind ||= inner.blind;
      } else if (this.meets(e, q, w.tol)) return true;
    }
    return false;
  }

  private meets(e: Entity, q: Quad, tol: number): boolean {
    if (e.type === 'XLINE' || e.type === 'RAY') {
      const { base: o, direction: d } = e;
      const far = 1e4 * (tol * 2000 + Math.hypot(o.x - q[0]!.x, o.y - q[0]!.y)) / (Math.hypot(d.x, d.y) || 1);
      return through(q, e.type === 'RAY' ? o : { x: o.x - d.x * far, y: o.y - d.y * far }, { x: o.x + d.x * far, y: o.y + d.y * far });
    }
    const b = this.box(e);
    if (!b || !boxMeets(q, b)) return false;
    if (e.type === 'HATCH') return this.fills(e, q, tol);
    const path = entityPath(e);
    return path ? passes(q, flattenPath(path, tol)) : true;
  }

  private fills(e: HatchEntity, q: Quad, tol: number): boolean {
    const rims = e.paths.map((p) => hatchPathPieces(p).map((x) => flattenPiece(x, tol)));
    if (rims.some((rim) => rim.some((x) => passes(q, x)))) return true;
    // 테두리가 지나지 않으면 네모 전체가 안이거나 밖이다
    const c = q[0]!;
    let odd = false;
    for (const rim of rims)
      for (const pts of rim)
        for (let i = 1; i < pts.length; i++) {
          const [a, d] = [pts[i - 1]!, pts[i]!];
          if (a.y > c.y !== d.y > c.y && c.x < a.x + ((c.y - a.y) * (d.x - a.x)) / (d.y - a.y)) odd = !odd;
        }
    return odd;
  }
}
