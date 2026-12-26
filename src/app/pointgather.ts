/**
 * 객체에서 번호를 달 점을 모은다(POINTSET — 803차): 블록의 자리 · 원과 호의 가운데 · 폴리선의 귀 · 선의 끝 · 점 객체. 점의 자리는 객체 스냅의 셈(snap-points.ts)이라 스냅으로 찍은 것과 같다.
 *  - 끄거나 동결한 도면층의 것과, 잘려 보이지 않는 것은 뺀다. inner면 블록과 이은 외부 참조 안까지 들어간다
 *  - 점마다 어느 객체의 몇 번째 점인지(src)를 적어, 도면을 고친 뒤 그 점이 옮겼는지 안다
 */
import { lwVertices } from '../core/lwpoly';
import { polyVertices } from '../core/polyverts';
import type { CadDocument, Entity, InsertEntity, LwPolylineEntity, PolylineEntity } from '../core/model';
import { tableKey } from '../core/model';
import { definitionName } from '../edit/dynblock';
import { placeOf } from '../edit/nested';
import { xclipShows } from '../edit/xclip';
import { type Mat, apply, applyDir, identity, withOcs } from '../geom/matrix';
import { type LayersNow, type Picker, seenLayer } from './pick';
import { defPoints } from './snap-points';
import type { RawSnap } from './snap';

export type PointKind = 'block' | 'center' | 'vertex' | 'end' | 'node';
export const POINT_KINDS: readonly PointKind[] = ['block', 'center', 'vertex', 'end', 'node'];
export interface Found {
  x: number;
  y: number;
  z: number;
  kind: PointKind;
  /** 어느 객체의 몇 번째 점인지: 핸들의 길과 점의 차례 */
  src: string;
  /** 도면층의 이름과, 블록의 자리면 그 이름 */
  layer: string;
  block: string;
  /** 폴리선의 귀면 다음 귀까지의 볼록 값(고르지 않게 늘인 호면 NaN)과 닫힌 폴리선인지 */
  bulge?: number;
  closed?: boolean;
  /** 그 객체의 점의 수(폴리선의 귀와 선의 끝). 하나뿐이면 1 */
  of: number;
}
export interface GatherOpt {
  kinds: ReadonlySet<PointKind>;
  inner: boolean;
  /** 숨긴 것과, 끄거나 동결한 도면층의 것도 */
  all?: boolean;
}
/** 볼 도면과, 그 도면의 도면층과 이은 외부 참조를 보는 길 */
export interface GatherIn {
  readonly doc: CadDocument;
  readonly hiddenObjects?: ReadonlySet<string> | null;
}
export type GatherFrom = Pick<Picker, 'layers'> & { xrefs?: Picker['xrefs'] };
const EVERY: LayersNow = () => undefined;

const DEEP = 32;
const MOST = 4_000_000;

/** 맨 위의 객체들에서. tops를 주지 않으면 모형에 보이는 것 모두 */
export function gather(st: GatherIn, picker: GatherFrom, tops: readonly Entity[], { kinds, inner, all = false }: GatherOpt, skip: (e: Entity) => boolean = () => false): Found[] {
  const out: Found[] = [];
  const walk = (doc: CadDocument, e: Entity, m: Mat, holder: string, layers: LayersNow, named: (k: string) => string, path: string, shows: (x: number, y: number) => boolean, depth: number): void => {
    const layer = seenLayer(e, holder, layers);
    if (layer === null) return;
    const own = `${path}${e.handle}`;
    const push = (p: { x: number; y: number; z?: number }, kind: PointKind, part: number, block = '', more: Partial<Found> = {}): void => {
      if (kinds.has(kind) && [p.x, p.y].every(Number.isFinite) && shows(p.x, p.y)) out.push({ x: p.x, y: p.y, z: Number.isFinite(p.z) ? p.z! : 0, kind, src: `${own}#${part}`, layer: named(layer), block, of: 1, ...more });
    };
    if (e.type !== 'INSERT') {
      const raw: RawSnap[] = [];
      switch (e.type) {
        case 'CIRCLE':
        case 'ARC':
        case 'ELLIPSE':
          if (!kinds.has('center')) return;
          defPoints(e, m, raw);
          return void raw.slice(0, 1).forEach((p) => p.kind === 'cen' && push(p, 'center', 0));
        case 'POINT':
          defPoints(e, m, raw);
          return void raw.forEach((p) => push(p, 'node', 0));
        case 'LINE':
          if (!kinds.has('end')) return;
          defPoints(e, m, raw);
          return void raw.filter((p) => p.kind === 'end').forEach((p, i, l) => push(p, 'end', i, '', { of: l.length }));
        case 'LWPOLYLINE':
        case 'POLYLINE':
          if (!kinds.has('vertex') || (e.type === 'POLYLINE' && e.kind !== '2d' && e.kind !== '3d')) return;
          defPoints(e, m, raw);
          return void ((bulge, closed) => raw.filter((p) => p.kind === 'end').forEach((p, i, l) => push(p, 'vertex', i, '', { bulge: bulge[i] ?? 0, closed, of: l.length })))(bulges(e, m), e.type === 'LWPOLYLINE' ? e.closed : !!(e.flags & 1));
        default:
          return;
      }
    }
    const def = doc.blocks.get(tableKey(e.block));
    const name = definitionName(doc, e) || e.block;
    const at = withOcs(m, e.extrusion);
    for (const c of cellsOf(e)) {
      const tag = c.i || c.j ? `@${c.i},${c.j}` : '';
      push(apply(at, c.e.insert.x, c.e.insert.y, c.e.insert.z), 'block', c.i * 65536 + c.j, name);
      if (!inner || !def || depth >= DEEP || def.flags & 12) continue;
      const clip = xclipShows(doc, c.e, m);
      const to = placeOf(c.e, def, m);
      for (const x of def.entities) if (x.type !== 'ATTDEF') walk(doc, x, to, layer, layers, named, `${own}${tag}/`, clip ? (x1, y1) => shows(x1, y1) && clip(x1, y1) : shows, depth + 1);
    }
  };
  for (const e of tops) {
    if (skip(e) || (!all && st.hiddenObjects?.has(e.handle))) continue;
    const now = all ? EVERY : picker.layers;
    walk(st.doc, e, identity(), '0', now, (k) => st.doc.layers.get(k)?.name ?? k, '', () => true, 0);
    if (!inner || e.type !== 'INSERT') continue;
    // 이은 외부 참조의 도면은 제 문서에 있다
    const holder = seenLayer(e, '0', now);
    if (holder !== null) for (const p of refParts(picker, e.handle)) walk(p.doc, p.e, p.m, holder, all ? EVERY : p.layers, p.named ?? ((k) => k), `${e.handle}/x${refTag(p.doc)}:`, p.shows, 1);
  }
  return out;
}

const refParts = (picker: GatherFrom | null, handle: string): ReturnType<NonNullable<Picker['xrefs']>['parts']> => picker?.xrefs?.parts(handle, [-1e15, -1e15, 1e15, 1e15], MOST) ?? [];
const refTag = (doc: CadDocument): string => tableKey(doc.header.get('$FINGERPRINTGUID')?.toString() ?? '').slice(1, 9);
/** 그 객체가 담은 이은 외부 참조의 도면들. 점의 길(src)에 적는 이름마다 */
export const refDocs = (picker: GatherFrom | null, handle: string): Map<string, CadDocument> => new Map(refParts(picker, handle).map((p) => [refTag(p.doc), p.doc]));

/** 귀마다의 볼록 값. 거울로 놓였으면 뒤집힌다 */
function bulges(e: LwPolylineEntity | PolylineEntity, m: Mat): number[] {
  const own = e.type === 'LWPOLYLINE' ? lwVertices(e).map((v) => v.bulge) : e.kind === '2d' && !(e.flags & 2) ? polyVertices(e).filter((v) => !(v.flags & 16)).map((v) => v.bulge) : [];
  if (!own.some(Boolean)) return own;
  const at = withOcs(m, e.extrusion);
  const [u, v] = [applyDir(at, 1, 0, 0), applyDir(at, 0, 1, 0)];
  const [a, b] = [Math.hypot(u.x, u.y), Math.hypot(v.x, v.y)];
  const flat = Math.abs(a / b - 1) < 1e-6 && Math.abs(u.x * v.x + u.y * v.y) < 1e-6 * a * b;
  const sign = u.x * v.y - u.y * v.x < 0 ? -1 : 1;
  return own.map((q) => (q ? (flat ? sign * q : NaN) : 0));
}

/** 다중 삽입의 칸마다 그 자리에 놓인 참조 */
function* cellsOf(e: InsertEntity): Generator<{ e: InsertEntity; i: number; j: number }> {
  const [cols, rows] = [Math.max(1, e.columnCount || 1), Math.max(1, e.rowCount || 1)];
  const [c, s] = [Math.cos(e.rotation), Math.sin(e.rotation)];
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      const [x, y] = [i * e.columnSpacing, j * e.rowSpacing];
      yield { i, j, e: i || j ? { ...e, insert: { x: e.insert.x + x * c - y * s, y: e.insert.y + x * s + y * c, z: e.insert.z } } : e };
    }
}
