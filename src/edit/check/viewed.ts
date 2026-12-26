/**
 * 뷰포트에 모형이 보이는지(여러 도면 점검 — 793차). 그리지 않고, 보이는 네모를 모형으로 옮겨 객체와 만나는지 본다.
 * 큰 테두리 안의 빈 곳을 보는 뷰포트를 가리려고 선은 상자가 아니라 지나는 길로 본다. 글 · 그림 · 채운 면은 상자로 본다
 *  - 일의 양: 뷰포트의 수 × 객체의 수. 상자는 객체마다 한 번만 재고, 보이는 것을 하나 찾으면 그친다
 * 한 점에 모형의 선이나 스냅할 점이 있는지도 답한다(803차 — 배치의 치수). 객체의 상자를 칸에 나눠 담아 점마다 걸리는 것만 본다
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
import { paperToModel, vpScale } from '../viewtools/vpsync';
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

/** 점에서 볼 때 상자 밖에 있어도 잡히는 점: 원과 호의 가운데 · 블록과 점의 자리 */
const seats = (e: Entity): P[] => (e.type === 'CIRCLE' || e.type === 'ARC' || e.type === 'ELLIPSE' ? [e.center] : e.type === 'INSERT' ? [e.insert] : e.type === 'POINT' ? [e.position] : []);

/** 객체의 상자를 나눠 담은 칸. 넓은 것과 상자를 모르는 것은 따로 */
class Cells {
  private readonly at = new Map<string, Entity[]>();
  private readonly wide: Entity[] = [];
  private readonly size: number;
  constructor(list: readonly Entity[], box: (e: Entity) => Box | null) {
    const own = list.map((e) => {
      const b = box(e);
      return { e, b: b && [b.minX, b.minY, b.maxX, b.maxY].every(Number.isFinite) ? seats(e).reduce((m, p) => ({ minX: Math.min(m.minX, p.x), minY: Math.min(m.minY, p.y), maxX: Math.max(m.maxX, p.x), maxY: Math.max(m.maxY, p.y) }), b) : null };
    });
    const spans = own.flatMap(({ b }) => (b ? [Math.max(b.maxX - b.minX, b.maxY - b.minY)] : [])).sort((p, q) => p - q);
    this.size = 2 * (spans[spans.length >> 1] || 1);
    for (const { e, b } of own) {
      const [x0, y0, x1, y1] = b ? [b.minX, b.minY, b.maxX, b.maxY].map((v) => Math.floor(v / this.size)) as [number, number, number, number] : [0, 0, Infinity, 0];
      if ((x1 - x0 + 1) * (y1 - y0 + 1) > 64) this.wide.push(e);
      else for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) ((k) => void (this.at.get(k)?.push(e) ?? this.at.set(k, [e])))(`${x} ${y}`);
    }
  }
  near(p: P, tol: number): Entity[] {
    const out = new Set(this.wide);
    for (const x of new Set([p.x - tol, p.x + tol].map((v) => Math.floor(v / this.size)))) for (const y of new Set([p.y - tol, p.y + tol].map((v) => Math.floor(v / this.size)))) for (const e of this.at.get(`${x} ${y}`) ?? []) out.add(e);
    return [...out];
  }
}

/** curves = 채운 면과 글은 빼고, 선과 스냅할 점만 본다 */
interface Look {
  frozen: ReadonlySet<string>;
  blind: boolean;
  tol: number;
  curves?: boolean;
}

export class ModelViews {
  private readonly boxes = new Map<Entity, Box | null>();
  private readonly cells = new Map<readonly Entity[], Cells>();
  constructor(private readonly doc: CadDocument) {}

  /** 보이는 것이 있는지. 입체로 보거나, 파일을 찾지 못한 외부 참조가 있어 알 수 없으면 null */
  shows(v: ViewportEntity): boolean | null {
    if (!planView(v)) return null;
    const quad = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([x, y]) => paperToModel(v, { x: v.center.x + (x * v.width) / 2, y: v.center.y + (y * v.height) / 2 }));
    const frozen = new Set(v.frozenLayers.map(tableKey));
    const w: Look = { frozen, blind: false, tol: Math.hypot(quad[2]!.x - quad[0]!.x, quad[2]!.y - quad[0]!.y) / 2000 };
    const seen = this.walk(this.doc.blocks.get(MODEL_SPACE)?.entities ?? [], quad, w, 0);
    return seen || (w.blind ? null : false);
  }

  /** 뷰포트 v 너머, 종이의 점 p에 모형의 선이나 스냅할 점이 있는지. 찾지 못한 외부 참조가 있어 알 수 없으면 null. tol = 종이의 거리 */
  touches(v: ViewportEntity, p: P, tol: number): boolean | null {
    const at = paperToModel(v, p);
    return this.spot(this.doc.blocks.get(MODEL_SPACE)?.entities ?? [], at, tol / vpScale(v), new Set(v.frozenLayers.map(tableKey)));
  }
  /** 그 객체들 가운데 점 p에 닿는 선이나 스냅할 점이 있는지 */
  drawnAt = (list: readonly Entity[], p: P, tol: number): boolean => this.spot(list, p, tol, new Set()) === true;

  private spot(list: readonly Entity[], p: P, tol: number, frozen: ReadonlySet<string>): boolean | null {
    let cells = this.cells.get(list);
    if (!cells) this.cells.set(list, (cells = new Cells(list, (e) => this.box(e))));
    const quad = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([x, y]) => ({ x: p.x + x * tol, y: p.y + y * tol }));
    const w: Look = { frozen, blind: false, tol, curves: true };
    return this.walk(cells.near(p, tol), quad, w, 0) || (w.blind ? null : false);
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

  private walk(list: readonly Entity[], q: Quad, w: Look, depth: number): boolean {
    for (const e of list) {
      const key = tableKey(e.layer);
      if (e.type === 'VIEWPORT' || e.type === 'ATTDEF' || !isShown(this.doc, e, depth > 0) || (w.frozen.has(key) && !(depth && key === '0'))) continue;
      if (w.curves && seats(e).some((p) => inside(q, p))) return true;
      if (e.type === 'INSERT') {
        const def = this.doc.blocks.get(tableKey(e.block));
        if (def && def.flags & 4 && !def.entities.length) {
          w.blind = true;
          continue;
        }
        const b = this.box(e);
        if (!b || !boxMeets(q, b)) continue;
        const back = def && e.rowCount <= 1 && e.columnCount <= 1 && depth < 32 ? affInv(placementMatrix(def.basePoint, e)) : null;
        if (!back) {
          // 여러 번 놓은 블록의 어느 칸에 닿는지는 보지 않는다
          if (w.curves) w.blind = true;
          else return true;
          continue;
        }
        const k = Math.sqrt(Math.abs(back[0] * back[3] - back[1] * back[2]));
        const inner = { ...w, tol: w.tol * k };
        if (this.walk(def!.entities, q.map((p) => affApply(back, p)), inner, depth + 1) || (!w.curves && e.attribs.some((a) => !(a.attFlags & 1) && this.meets(a, q, w)))) return true;
        w.blind ||= inner.blind;
      } else if (this.meets(e, q, w)) return true;
    }
    return false;
  }

  private meets(e: Entity, q: Quad, { tol, curves }: Look): boolean {
    if (e.type === 'XLINE' || e.type === 'RAY') {
      const { base: o, direction: d } = e;
      const far = 1e4 * (tol * 2000 + Math.hypot(o.x - q[0]!.x, o.y - q[0]!.y)) / (Math.hypot(d.x, d.y) || 1);
      return through(q, e.type === 'RAY' ? o : { x: o.x - d.x * far, y: o.y - d.y * far }, { x: o.x + d.x * far, y: o.y + d.y * far });
    }
    const b = this.box(e);
    if (!b || !boxMeets(q, b)) return false;
    if (e.type === 'HATCH') return !curves && this.fills(e, q, tol);
    const path = entityPath(e);
    return path ? passes(q, flattenPath(path, curves ? tol / 4 : tol)) : !curves;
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
