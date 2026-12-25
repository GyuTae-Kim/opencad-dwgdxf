/**
 * 도면층마다의 물량(LAYERQTY — 783차)의 셈: 선의 개수와 길이, 해치의 개수와 넓이, 블록의 개수를 도면층 · 색 · 선종류마다 모으고, 꼭 같은 자리에 두 번 그린 것을 찾는다.
 * 화면과 앱을 모른다. AutoCAD에 같은 명령이 없어 규칙은 모두 정한 것이다.
 *
 *  - 블록은 펼치지 않는다. 길이와 넓이는 놓인 자리가 아니라 늘어난 정도(변환의 3 × 3 부분 C의 CᵀC)만 따르므로, 정의마다 늘어난 정도마다 한 번 셈해
 *    놓인 수를 곱한다. 겹겹이 든 블록도 정의의 수만큼만 훑는다. 배율이 고르면 한 번 셈한 값에 배율(넓이는 그 제곱)을 곱하고, 다르면 놓인 꼴로 잰다
 *  - 블록 안의 도면층 0은 참조가 놓인 도면층, ByBlock은 참조의 색 · 선종류를 따른다. 정의에서는 그 자리를 비워 두었다가(도면층 '', 색 'B') 놓을 때 채운다
 *  - 겹친 것은 자리를 보아야 하므로 펼쳐서 찾는다(twins.ts). 펼칠 객체가 TWINS_MAX를 넘으면 맨 위의 객체끼리만 본다
 */
import { minsertCells, minsertGrid } from '../core/limits';
import { type BlockDef, type CadColor, type CadDocument, type Entity, type HatchEntity, type InsertEntity, type MLineEntity, type Vec3, isPaperView, tableKey } from '../core/model';
import { hatchArea } from '../app/inquiry';
import { type Mat, applyDir, identity, multiply, rotationZ, scaling, translation, withOcs } from '../geom/matrix';
import { colorKey } from './express/cdorder';
import { blockDisplayName } from './extract';
import { planeScale, shapeLength, trueShape } from './geom/placed';
import { elementCount, runsOf, segmentCount, segmentFrame } from './mline/geom';
import { innerOf, mayEnclose } from './inner';
import { Overlaps } from './overlaps';
import { Twins } from './twins';
import { xclipParts } from './xclip';

/** 도면 하나를 보는 법: 도면층(표 열쇠)의 지금 상태와 색 · 선종류 */
export interface Sheet {
  doc: CadDocument;
  state(key: string): { on: boolean; frozen: boolean } | undefined;
  color(key: string): string;
  linetype(key: string): string;
  /** 표에 적을 도면층의 열쇠(외부 참조의 것은 `참조|도면층`) */
  named(key: string): string;
  /** 맨 위의 ByBlock 객체가 따르는 색 */
  block: string;
}

/** 놓인 외부 참조 하나 */
export interface PlacedSheet {
  sheet: Sheet;
  /** 참조 도면의 모형 */
  entities: readonly Entity[];
  m: Mat;
  /** 자르기 경계가 있다 */
  clipped: boolean;
}

export interface Group {
  /** 색 열쇠(cdorder.ts colorKey)와 선종류(표 열쇠) */
  color: string;
  ltype: string;
  /** 선의 개수와 길이 */
  n: number;
  len: number;
  /** 해치의 개수와 넓이 */
  hn: number;
  area: number;
  /** 그 가운데 이름 있는 블록 안의 것 */
  inN: number;
  inLen: number;
  inHn: number;
  inArea: number;
  /** 담은 맨 위 객체들 */
  handles: string[];
}

export interface LayerQty {
  key: string;
  groups: Group[];
  /** 블록 이름마다의 개수 */
  blocks: { name: string; n: number; handles: string[] }[];
  /** 같은 도면층의 앞엣것과 꼭 같은 자리에 있는 것 */
  twins: { n: number; len: number; hn: number; area: number; bn: number; handles: string[] };
  /** 같은 도면층의 다른 선과 한 줄 위에서 일부만 겹친 자리: 곳의 수, 두 번 든 길이, 겹친 것을 담은 맨 위 객체들. twins에 든 것은 뺀다 */
  parts: { n: number; len: number; handles: string[] };
}

export interface Quantities {
  layers: LayerQty[];
  /** 꺼지거나 동결된 도면층마다 뺀 객체 수 */
  off: Map<string, number>;
  /** 숨긴 맨 위 객체 수 */
  hidden: number;
  /** 길이나 넓이를 세지 않는 종류마다의 객체 수(DXF 이름) */
  skipped: Map<string, number>;
  /** 자르기로 일부를 가린 참조의 수(가려진 것까지 온 값으로 셌다) */
  clipped: number;
  mlines: number;
  /** 만난 외부 참조 블록(도면과 블록 열쇠) */
  xrefs: { doc: CadDocument; key: string }[];
  /** 겹친 것을 블록 안까지 보았는지 */
  deep: boolean;
  /** 메모리가 모자라 일부만 겹친 선을 찾지 못했다 */
  lean: boolean;
}

export interface QtyInput {
  sheet: Sheet;
  entities: readonly Entity[];
  /** 숨긴 객체인지(HIDEOBJECTS) */
  hides?: (handle: string) => boolean;
  /** 맨 위 객체가 담은 외부 참조들의 그림 */
  placed?: (handle: string) => readonly PlacedSheet[];
  /** 한참 셈할 때마다 부른다(화면을 그릴 틈). 던지면 그만둔다 */
  rest?: () => Promise<unknown>;
  /** 겹친 것을 찾으려고 펼치는 객체 수. 넘으면 맨 위의 것끼리만 본다 */
  twinsMax?: number;
}

/** 겹친 것을 찾으려고 펼치는 객체 수: 표식을 이만큼까지 간직한다 */
export const TWINS_MAX = 1_000_000;
/** 그리기와 같은 깊이(render/build.ts) */
const DEEP = 16;

const CURVES = new Set(['LINE', 'LWPOLYLINE', 'POLYLINE', 'CIRCLE', 'ARC', 'ELLIPSE', 'SPLINE', 'MLINE']);
const isCurve = (e: Entity): boolean => CURVES.has(e.type) && (e.type !== 'POLYLINE' || e.kind === '2d' || e.kind === '3d');
const isHatch = (e: Entity): e is HatchEntity => e.type === 'HATCH' || e.type === 'MPOLYGON';
/** 세지 않는 종류의 이름 */
const kindOf = (e: Entity): string => (e.type === 'UNKNOWN' ? e.originalType || e.type : e.type);
/** 이름 없는 블록(배열 · 무명 묶음)에 든 것은 블록 안으로 치지 않는다: 배열로 늘어놓은 선은 그냥 선이다 */
const isNamed = (name: string): boolean => !name.startsWith('*');

// ---------------------------------------------------------------------------
// 늘어난 정도
// ---------------------------------------------------------------------------

/** 변환의 3 × 3 부분 C의 CᵀC(xx xy xz yy yz zz) */
type Stretch = readonly [number, number, number, number, number, number];
const SAME: Stretch = [1, 0, 0, 1, 0, 1];

/** 늘어난 정도 g인 자리에 변환 m으로 놓은 것의 늘어난 정도 */
function stretched(g: Stretch, m: Mat): Stretch {
  const [xx, xy, xz, yy, yz, zz] = g;
  const of = (i: number, j: number): number => {
    const [a, b, c, d, e, f] = [m[i]!, m[i + 4]!, m[i + 8]!, m[j]!, m[j + 4]!, m[j + 8]!];
    return a * (xx * d + xy * e + xz * f) + b * (xy * d + yy * e + yz * f) + c * (xz * d + yz * e + zz * f);
  };
  return [of(0, 0), of(0, 1), of(0, 2), of(1, 1), of(1, 2), of(2, 2)];
}

/** 배율 k를 떼어 낸 나머지. 돌리거나 뒤집거나 고르게 늘리기만 했으면 SAME과 같은 수가 된다 */
function shrunk(g: Stretch): { k: number; g: Stretch } {
  const k2 = g[0];
  if (!(k2 > 0) || !Number.isFinite(k2)) return { k: 0, g: SAME };
  return { k: Math.sqrt(k2), g: g.map((v) => Math.round((v / k2) * 1e12) / 1e12 + 0) as unknown as Stretch };
}

/** 늘어난 정도가 g인 변환 하나(길이와 넓이는 돌리고 뒤집어도 같다) */
function matOf([xx, xy, xz, yy, yz, zz]: Stretch): Mat {
  const a = Math.sqrt(xx);
  const [b, c] = [xy / a, xz / a];
  const d = Math.sqrt(Math.max(0, yy - b * b));
  const e = d ? (yz - b * c) / d : 0;
  const m = identity();
  [m[0], m[1], m[2], m[5], m[6], m[10]] = [a, b, c, d, e, Math.sqrt(Math.max(0, zz - c * c - e * e))];
  return m;
}

const sizeOf = (p: Vec3): number => Math.abs(p.x) + Math.abs(p.y) + Math.abs(p.z);
/** 변환이 길이를 많아야 몇 배로 늘리는지(어림) */
const stretchOf = (m: Mat): number => Math.sqrt([0, 1, 2, 4, 5, 6, 8, 9, 10].reduce((s, i) => s + m[i]! * m[i]!, 0));

/** 담은 좌표에 놓은 참조의 변환(app/snap-block.ts blockMatrix와 같다) */
function placeOf(e: InsertEntity, b: BlockDef, m: Mat): Mat {
  const local = multiply(translation(e.insert.x, e.insert.y, e.insert.z), multiply(rotationZ(e.rotation), scaling(e.scale.x || 1, e.scale.y || 1, e.scale.z || 1)));
  return multiply(withOcs(m, e.extrusion), multiply(local, translation(-b.basePoint.x, -b.basePoint.y, -b.basePoint.z)));
}

// ---------------------------------------------------------------------------
// 객체 하나
// ---------------------------------------------------------------------------

const areas = new WeakMap<HatchEntity, number>();
/** 해치의 제 평면의 넓이. 객체는 고치면 새것이 되므로 한 번만 잰다 */
function areaIn(e: HatchEntity): number {
  let a = areas.get(e);
  if (a === undefined) areas.set(e, (a = hatchArea(e)));
  return a;
}

/** 여러 줄의 마디마다 모든 선이 끊긴 길이를 뺀, 지나간 길의 마디들(시작 · 방향 · 길이 비율) */
function mlineLength(e: MLineEntity, m: Mat): number {
  const n = segmentCount(e);
  const elements = elementCount(e);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const a = e.vertices[i]!.position;
    const b = e.vertices[(i + 1) % e.vertices.length]!.position;
    const flat = Math.hypot(b.x - a.x, b.y - a.y);
    const d = applyDir(m, b.x - a.x, b.y - a.y, b.z - a.z);
    let gap = 0;
    // 모든 선이 함께 끊긴 곳만 뺀다(MLEDIT의 모두 자르기)
    let cut: [number, number][] | null = null;
    for (let k = 0; k < elements && flat > 0 && cut?.length !== 0; k++) {
      const f = segmentFrame(e, i, k);
      const at = ((f.s.x - a.x) * (b.x - a.x) + (f.s.y - a.y) * (b.y - a.y)) / flat;
      const runs = runsOf(e.vertices[i]!.elements[k]?.params ?? [], f.len);
      const holes: [number, number][] = [];
      let from = 0;
      for (const [s, t] of [...runs, [f.len, f.len] as [number, number]]) {
        if (s > from) holes.push([at + from, at + s]);
        from = Math.max(from, t);
      }
      cut = cut ? cut.flatMap(([s, t]) => holes.map(([u, v]): [number, number] => [Math.max(s, u), Math.min(t, v)]).filter(([u, v]) => v > u)) : holes;
    }
    for (const [s, t] of cut ?? []) gap += Math.max(0, Math.min(flat, t) - Math.max(0, s));
    sum += Math.hypot(d.x, d.y, d.z) * (flat > 0 ? 1 - gap / flat : 1);
  }
  return sum;
}

/** 변환 m으로 놓은 선의 길이. 그려지지 않는 곡선(반지름 0)은 0 */
function curveLength(e: Entity, m: Mat): number {
  if (e.type === 'MLINE') return mlineLength(e, m);
  const s = trueShape(e, m);
  return s ? shapeLength(s) : 0;
}

// ---------------------------------------------------------------------------
// 블록 하나에 든 것
// ---------------------------------------------------------------------------

/** 도면층 · 색 · 선종류가 같은 것들. 도면층 ''은 참조가 놓인 도면층, 색과 선종류 'B'는 참조의 것, `L:도면층`은 그 도면층의 것 */
interface Part {
  layer: string;
  color: string;
  ltype: string;
  inside: boolean;
  n: number;
  len: number;
  hn: number;
  area: number;
}
/** 도면층마다 세는 것 하나: 블록(이름)이나 세지 않는 종류 */
interface Tally {
  layer: string;
  name: string;
  n: number;
}

class Content {
  readonly parts = new Map<string, Part>();
  readonly blocks = new Map<string, Tally>();
  readonly skipped = new Map<string, Tally>();
  readonly off = new Map<string, number>();
  readonly xrefs = new Set<string>();
  clipped = 0;
  mlines = 0;
  /** 도면층을 비워 둔 참조들의 수(그 도면층을 껐으면 뺀 객체로 센다) */
  free = 0;
  /** 펼친 객체 수 */
  total = 0;
  /** 참조의 도면층 · 색 · 선종류로 채운 것 */
  readonly dressed = new Map<string, Content>();
  /** 채운 것이 담길 표의 줄 */
  rows: { row: Group; part: Part }[] | null = null;

  part(layer: string, color: string, ltype: string, inside: boolean): Part {
    const k = `${layer}\n${color}\n${ltype}\n${inside ? 1 : 0}`;
    let p = this.parts.get(k);
    if (!p) this.parts.set(k, (p = { layer, color, ltype, inside, n: 0, len: 0, hn: 0, area: 0 }));
    return p;
  }
  add(to: 'blocks' | 'skipped', layer: string, name: string, n: number): void {
    const k = `${layer}\n${name}`;
    const t = this[to].get(k);
    if (t) t.n += n;
    else this[to].set(k, { layer, name, n });
  }
  drop(layer: string, n: number): void {
    this.off.set(layer, (this.off.get(layer) ?? 0) + n);
  }
  /** 다른 것을 n번, 배율 k로 놓아 더한다 */
  take(o: Content, n: number, k: number): void {
    for (const p of o.parts.values()) {
      const t = this.part(p.layer, p.color, p.ltype, p.inside);
      t.n += p.n * n;
      t.len += p.len * n * k;
      t.hn += p.hn * n;
      t.area += p.area * n * k * k;
    }
    for (const t of o.blocks.values()) this.add('blocks', t.layer, t.name, t.n * n);
    for (const t of o.skipped.values()) this.add('skipped', t.layer, t.name, t.n * n);
    for (const [l, v] of o.off) this.drop(l, v * n);
    for (const x of o.xrefs) this.xrefs.add(x);
    this.clipped += o.clipped * n;
    this.mlines += o.mlines * n;
    this.free += o.free * n;
    this.total += o.total * n;
  }
}

const colorIn = (c: CadColor, layer: string): string => (c.aci === 256 ? `L:${layer}` : c.aci === 0 ? 'B' : colorKey({ ...c, aci: Math.abs(c.aci) }));
function ltypeIn(name: string, layer: string): string {
  const k = tableKey(name);
  return !k || k === 'BYLAYER' ? `L:${layer}` : k === 'BYBLOCK' ? 'B' : k;
}
/** 도면층이 보이는지. 비워 둔 도면층은 놓을 때 본다 */
const seen = (sheet: Sheet, layer: string): boolean => {
  const s = layer === '' ? undefined : sheet.state(layer);
  return !s || (s.on && !s.frozen);
};
const isFrozen = (sheet: Sheet, layer: string): boolean => layer !== '' && !!sheet.state(layer)?.frozen;

/** 참조의 도면층 · 색 · 선종류로 빈 자리를 채운다. named = 이름 있는 블록 */
function dress(sheet: Sheet, o: Content, layer: string, color: string, ltype: string, named: boolean): Content {
  const k = `${layer}\n${color}\n${ltype}\n${named ? 1 : 0}`;
  let out = o.dressed.get(k);
  if (out) return out;
  o.dressed.set(k, (out = new Content()));
  const fill = (v: string, by: string): string => (v === 'B' ? by : v === 'L:' ? `L:${layer}` : v);
  const shown = seen(sheet, layer);
  for (const p of o.parts.values()) {
    if (p.layer === '' && !shown) {
      out.drop(layer, p.n + p.hn);
      continue;
    }
    const t = out.part(p.layer || layer, fill(p.color, color), fill(p.ltype, ltype), named || p.inside);
    t.n += p.n;
    t.len += p.len;
    t.hn += p.hn;
    t.area += p.area;
  }
  for (const to of ['blocks', 'skipped'] as const)
    for (const t of o[to].values()) {
      if (t.layer || shown) out.add(to, t.layer || layer, t.name, t.n);
      else if (to === 'skipped') out.drop(layer, t.n);
    }
  if (layer === '') out.free = o.free;
  else if (!shown && o.free) out.drop(layer, o.free);
  for (const [l, n] of o.off) out.drop(l || layer, n);
  for (const x of o.xrefs) out.xrefs.add(x);
  [out.clipped, out.mlines, out.total] = [o.clipped, o.mlines, o.total];
  return out;
}

const isClipped = (doc: CadDocument, e: InsertEntity): boolean => !!e.xdict && !!xclipParts(doc, e).filter?.displayBoundary;

/** 도면 하나의 블록들을 셈한다 */
class Counter {
  private readonly known = new Map<string, Content>();
  private readonly busy = new Set<string>();
  private ticks = 0;

  constructor(
    readonly sheet: Sheet,
    private readonly rest: () => Promise<unknown>,
  ) {}

  /** 객체들을 늘어난 정도 g로 놓은 것. free = 도면층 0을 비워 둔다(블록 안) */
  async sum(entities: readonly Entity[], g: Stretch, free: boolean, depth = 0): Promise<Content> {
    const out = new Content();
    const m = matOf(g);
    for (const e of entities) {
      if (!(++this.ticks & 63)) await this.rest();
      await this.one(e, g, m, free, depth, out);
    }
    return out;
  }

  /** 객체 하나를 out에 더한다. 기다릴 일이 없으면 바로 끝난다 */
  one(e: Entity, g: Stretch, m: Mat, free: boolean, depth: number, out: Content): Promise<void> | void {
    if (e.invisible || (e.type === 'ATTDEF' && free) || isPaperView(e)) return;
    const own = tableKey(e.layer);
    const layer = free && own === '0' ? '' : own;
    const shown = seen(this.sheet, layer);
    if (e.type === 'INSERT') return this.insert(e, g, layer, shown, depth, out);
    if (!shown) return out.drop(layer, 1);
    out.total++;
    const curve = isCurve(e);
    if (!curve && !isHatch(e)) return out.add('skipped', layer, kindOf(e), 1);
    const p = out.part(layer, colorIn(e.color, layer), ltypeIn(e.linetype, layer), false);
    if (curve) {
      p.n++;
      p.len += curveLength(e, m);
      if (e.type === 'MLINE') out.mlines++;
    } else {
      p.hn++;
      p.area += areaIn(e as HatchEntity) * planeScale(e, m);
    }
  }

  private async insert(e: InsertEntity, g: Stretch, layer: string, shown: boolean, depth: number, out: Content): Promise<void> {
    const c = await this.inside(e, g, layer, shown, depth, out);
    if (c) out.take(c.own, minsertCells(e), c.k);
  }

  /** 참조 하나에 든 것(참조의 특성으로 채운 한 칸의 것과 배율). 참조 자신은 out에 더한다 */
  async inside(e: InsertEntity, g: Stretch, layer: string, shown: boolean, depth: number, out: Content): Promise<{ own: Content; k: number } | null> {
    const { doc } = this.sheet;
    const key = tableKey(e.block);
    const def = doc.blocks.get(key);
    const cells = minsertCells(e);
    if (!shown) out.drop(layer, 1);
    else if (layer === '') out.free++;
    // 참조의 도면층을 동결하면 통째로 숨고, 끄면 그 안의 도면층 0만 숨는다(pick.ts seenLayer)
    if (isFrozen(this.sheet, layer)) return null;
    out.total += cells;
    if (def && def.flags & 4) {
      out.xrefs.add(key);
      return null;
    }
    const name = blockDisplayName(doc, e);
    if (shown && isNamed(name)) out.add('blocks', layer, name, cells);
    if (!def || depth >= DEEP) return null;
    if (isClipped(doc, e)) out.clipped += cells;
    const { k, g: at } = shrunk(stretched(g, placeOf(e, def, identity())));
    const id = `${key}\n${at.join()}`;
    // 저를 품은(망가진) 블록
    if (!k || this.busy.has(key)) return null;
    let own = this.known.get(id);
    if (!own) {
      this.busy.add(key);
      try {
        this.known.set(id, (own = await this.sum(def.entities, at, true, depth + 1)));
      } finally {
        this.busy.delete(key);
      }
    }
    return { own: dress(this.sheet, own, layer, colorIn(e.color, layer), ltypeIn(e.linetype, layer), isNamed(name)), k };
  }
}

// ---------------------------------------------------------------------------
// 모두
// ---------------------------------------------------------------------------

export async function quantities(input: QtyInput): Promise<Quantities> {
  const { sheet: top, entities, hides, placed } = input;
  const rest = input.rest ?? (() => Promise.resolve());
  const layers = new Map<string, LayerQty & { byKey: Map<string, Group>; byName: Map<string, LayerQty['blocks'][number]> }>();
  const out: Quantities = { layers: [], off: new Map(), hidden: 0, skipped: new Map(), clipped: 0, mlines: 0, xrefs: [], deep: true, lean: false };
  const layerOf = (key: string) => {
    let l = layers.get(key);
    if (!l) layers.set(key, (l = { key, groups: [], blocks: [], twins: { n: 0, len: 0, hn: 0, area: 0, bn: 0, handles: [] }, parts: { n: 0, len: 0, handles: [] }, byKey: new Map(), byName: new Map() }));
    return l;
  };
  const mine = (handles: string[], h: string): void => {
    if (handles.at(-1) !== h) handles.push(h);
  };
  /** 도면층 ''은 참조가 놓인 도면층이라 그 도면의 도면층 0이 말한다 */
  const colorOf = (s: Sheet, v: string): string => (v === 'B' ? s.block : v.startsWith('L:') ? s.color(v.slice(2) || '0') : v);
  const ltypeOf = (s: Sheet, v: string): string => (v === 'B' ? 'CONTINUOUS' : v.startsWith('L:') ? tableKey(s.linetype(v.slice(2) || '0')) : v);
  const rowOf = (s: Sheet, layer: string, c: string, t: string): Group => {
    const l = layerOf(s.named(layer || '0'));
    const [color, ltype] = [colorOf(s, c), ltypeOf(s, t)];
    const id = `${color}\n${ltype}`;
    let row = l.byKey.get(id);
    if (!row) {
      l.byKey.set(id, (row = { color, ltype, n: 0, len: 0, hn: 0, area: 0, inN: 0, inLen: 0, inHn: 0, inArea: 0, handles: [] }));
      l.groups.push(row);
    }
    return row;
  };
  const settle = (s: Sheet, c: Content, handle: string, cells: number, k: number): void => {
    c.rows ??= [...c.parts.values()].map((part) => ({ row: rowOf(s, part.layer, part.color, part.ltype), part }));
    for (const { row, part: p } of c.rows) {
      const [n, len, hn, area] = [p.n * cells, p.len * cells * k, p.hn * cells, p.area * cells * k * k];
      row.n += n;
      row.len += len;
      row.hn += hn;
      row.area += area;
      if (p.inside) {
        row.inN += n;
        row.inLen += len;
        row.inHn += hn;
        row.inArea += area;
      }
      mine(row.handles, handle);
    }
    for (const t of c.blocks.values()) {
      const l = layerOf(s.named(t.layer || '0'));
      let b = l.byName.get(tableKey(t.name));
      if (!b) {
        l.byName.set(tableKey(t.name), (b = { name: t.name, n: 0, handles: [] }));
        l.blocks.push(b);
      }
      b.n += t.n * cells;
      mine(b.handles, handle);
    }
    for (const t of c.skipped.values()) out.skipped.set(t.name, (out.skipped.get(t.name) ?? 0) + t.n * cells);
    for (const [l, n] of c.off) {
      const key = s.named(l || '0');
      out.off.set(key, (out.off.get(key) ?? 0) + n * cells);
    }
    out.clipped += c.clipped * cells;
    out.mlines += c.mlines * cells;
    for (const key of c.xrefs) if (!out.xrefs.some((x) => x.doc === s.doc && x.key === key)) out.xrefs.push({ doc: s.doc, key });
  };

  const main = new Counter(top, rest);
  const counters = new Map<Sheet, Counter>();
  const flat = matOf(SAME);
  let total = 0;
  /** 겹친 것을 볼 맨 위 객체들 */
  const list: Entity[] = [];
  let ticks = 0;
  for (const e of entities) {
    if (!(++ticks & 63)) await rest();
    if (isPaperView(e)) continue;
    if (e.invisible || hides?.(e.handle)) {
      out.hidden++;
      continue;
    }
    list.push(e);
    const layer = tableKey(e.layer);
    const shown = seen(top, layer);
    if (e.type !== 'INSERT') {
      if (!shown) out.off.set(layer, (out.off.get(layer) ?? 0) + 1);
      else if (isCurve(e) || isHatch(e)) {
        const row = rowOf(top, layer, colorIn(e.color, layer), ltypeIn(e.linetype, layer));
        if (isHatch(e)) {
          row.hn++;
          row.area += areaIn(e) * planeScale(e, flat);
        } else {
          row.n++;
          row.len += curveLength(e, flat);
          if (e.type === 'MLINE') out.mlines++;
        }
        mine(row.handles, e.handle);
        total++;
      } else out.skipped.set(kindOf(e), (out.skipped.get(kindOf(e)) ?? 0) + 1);
      continue;
    }
    const c = new Content();
    const inner = await main.inside(e, SAME, layer, shown, 0, c);
    settle(top, c, e.handle, 1, 1);
    total += c.total;
    if (inner) {
      settle(top, inner.own, e.handle, minsertCells(e), inner.k);
      total += inner.own.total * minsertCells(e);
    }
    if (!c.xrefs.size && !inner?.own.xrefs.size) continue;
    for (const p of placed?.(e.handle) ?? []) {
      let w = counters.get(p.sheet);
      if (!w) counters.set(p.sheet, (w = new Counter(p.sheet, rest)));
      const { k, g } = shrunk(stretched(SAME, p.m));
      if (!k) continue;
      const own = await w.sum(p.entities, g, true);
      // 참조가 놓인 도면층을 껐으면 그 도면의 도면층 0이 숨는다
      const shown = dress(p.sheet, own, '0', p.sheet.block, 'CONTINUOUS', false);
      settle(p.sheet, shown, e.handle, 1, k);
      if (p.clipped) out.clipped++;
      total += own.total;
    }
  }

  // --- 겹친 것 ---
  out.deep = total <= (input.twinsMax ?? TWINS_MAX);
  const twins = new Twins();
  /** 꼭 같은 것을 뺀 나머지에서 일부만 겹친 선을 찾는다 */
  let overlaps: Overlaps | null = new Overlaps((id) => {
    const { e, m } = twins.kept(id);
    return innerOf(e, m, rest);
  });
  const spare = (e: unknown): void => {
    if (!(e instanceof RangeError)) throw e;
    [overlaps, out.lean] = [null, true];
  };
  /** 보고 있는 맨 위 객체의 번호 */
  let root = 0;
  const still = identity();
  /** 변환 m(번호 id)으로 놓은 것들. far = 거기까지 오며 더한 옮김의 크기: 셈의 끝자리가 이만큼 커진다 */
  const walk = async (s: Sheet, l: readonly Entity[], m: Mat, id: number, far: number, holder: string | null, depth: number, handle: string | null, chain: readonly string[]): Promise<void> => {
    for (const e of l) {
      if (!(++ticks & 63)) await rest();
      if (e.invisible) continue;
      const own = tableKey(e.layer);
      const layer = holder !== null && own === '0' ? holder : own;
      const st = s.state(layer);
      const shown = !st || (st.on && !st.frozen);
      const t = shown ? layers.get(s.named(layer))?.twins : undefined;
      if (e.type === 'INSERT') {
        const key = tableKey(e.block);
        const def = s.doc.blocks.get(key);
        if (!def || def.flags & 4 || st?.frozen || depth >= DEEP || chain.includes(key)) continue;
        const bm = placeOf(e, def, m);
        const [{ insert: i, scale: k }, b] = [e, def.basePoint];
        const wide = far + stretchOf(m) * (sizeOf(i) + sizeOf(b) * Math.max(Math.abs(k.x), Math.abs(k.y), Math.abs(k.z), 1));
        const name = blockDisplayName(s.doc, e);
        const { rows, cols } = minsertGrid(e);
        // 칸을 펼치지 않으면 칸의 나눔까지 같아야 같은 것이다
        const seed = `B${s.named(layer)}\n${tableKey(name)}${out.deep ? '' : `\n${rows}:${cols}:${e.rowSpacing}:${e.columnSpacing}`}`;
        const cell = (c: number, r: number): Mat => {
          if (!c && !r) return bm;
          const [cos, sin] = [Math.cos(e.rotation), Math.sin(e.rotation)];
          const [x, y] = [c * e.columnSpacing, r * e.rowSpacing];
          const d = applyDir(withOcs(m, e.extrusion), cos * x - sin * y, sin * x + cos * y, 0);
          const at = new Float64Array(bm);
          at[3] = bm[3]! + d.x;
          at[7] = bm[7]! + d.y;
          at[11] = bm[11]! + d.z;
          return at;
        };
        let same = t !== undefined;
        for (let r = 0; r < (out.deep ? rows : 1); r++)
          for (let c = 0; c < (out.deep ? cols : 1); c++) {
            const at = cell(c, r);
            const no = twins.keep(at);
            const reach = wide + sizeOf({ x: at[3]! - bm[3]!, y: at[7]! - bm[7]!, z: at[11]! - bm[11]! });
            if (t && !twins.had(seed, e, at, no, reach)) same = false;
            else if (t && isNamed(name)) t.bn += out.deep ? 1 : minsertCells(e);
            if (out.deep) await walk(s, def.entities, at, no, reach, layer, depth + 1, null, [...chain, key]);
          }
        if (same && handle !== null) t!.handles.push(e.handle);
        continue;
      }
      if (!t) continue;
      if (isCurve(e)) {
        // 여러 줄은 여러 줄끼리
        const had = twins.had(`${e.type === 'MLINE' ? 'M' : 'C'}${s.named(layer)}`, e, m, id, far);
        if (had === false && e.type !== 'MLINE' && e.type !== 'SPLINE')
          try {
            const { t: trace, tol, id: shape } = twins.last!;
            overlaps?.add(s.named(layer), trace, tol, root, mayEnclose(e) ? shape : -1);
          } catch (x) {
            spare(x);
          }
        if (!had) continue;
        t.n++;
        t.len += curveLength(e, m);
      } else if (isHatch(e)) {
        if (!twins.had(`H${s.named(layer)}`, e, m, id, far)) continue;
        t.hn++;
        t.area += areaIn(e) * planeScale(e, m);
      } else continue;
      if (handle !== null) t.handles.push(e.handle);
    }
  };
  const here = twins.keep(still);
  for (const [i, e] of list.entries()) {
    root = i;
    await walk(top, [e], still, here, 0, null, 0, e.handle, []);
    if (out.deep && e.type === 'INSERT') for (const p of placed?.(e.handle) ?? []) await walk(p.sheet, p.entities, p.m, twins.keep(p.m), sizeOf({ x: p.m[3]!, y: p.m[7]!, z: p.m[11]! }), '0', 0, null, []);
  }

  try {
    for await (const [key, { n, len, owners }] of overlaps?.shared(rest) ?? []) layers.get(key)!.parts = { n, len, handles: [...owners].sort((a, b) => a - b).map((i) => list[i]!.handle) };
  } catch (x) {
    spare(x);
  }

  const order = new Intl.Collator('ko', { numeric: true });
  out.layers = [...layers.values()]
    .map(({ byKey: _k, byName: _n, ...l }) => l)
    .sort((a, b) => order.compare(a.key, b.key));
  for (const l of out.layers) {
    l.groups.sort((a, b) => b.len - a.len || b.area - a.area || order.compare(a.color + a.ltype, b.color + b.ltype));
    l.blocks.sort((a, b) => order.compare(a.name, b.name));
  }
  return out;
}
