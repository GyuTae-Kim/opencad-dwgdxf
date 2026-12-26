/**
 * 바뀐 것 하나가 도면에서 차지한 자리들(806차): 구름이 두를 데. 화면을 모른다. 정한 것이다
 *  - 새로 생긴 것과 지워진 것은 그 자리, 옮긴 것은 옛 자리와 새 자리
 *  - 선 · 폴리선 · 호는 달라진 토막만: 벽 전체를 그린 폴리선의 귀 하나를 옮겼다고 도면을 통째로 두르지 않게. 늘어난 선은 늘어난 몫만
 *  - 블록의 정의가 바뀌었으면 그 안에서 바뀐 자리를, 놓인 곳마다. 속성과 표는 바뀐 칸만, 치수는 값을 적은 자리만
 * 일의 양: 바뀐 것의 수에 비례한다. 블록의 정의는 짝마다 한 번만 견준다
 */
import type { CadDocument, Entity, InsertEntity, Vec2 } from '../../core/model';
import { tableKey } from '../../core/model';
import { dimDisplayText } from '../../app/inquiry';
import type { Change } from '../compare/changes';
import { listChanges } from '../compare/changes';
import { compareDrawings, hiddenLayers } from '../compare/match';
import type { CompareOptions } from '../compare/signature';
import { spaceAsModel } from '../compare/viewdiff';
import { type Piece, flattenPiece, pieceAt, pieceSize } from '../geom/curve';
import { type Affine, affApply, affMul, affTranslate } from '../geom/math';
import { entityPath } from '../geom/path';
import { entityBounds } from '../geom/query';
import { isEditableTable } from '../table/entity';
import { cellRect, getText } from '../table/model';
import { readTable } from '../table/read';
import { placementMatrix } from '../viewtools/xcompare';
import type { Skip } from './job';
import { isCloud, isTag } from './mark';

/** 자리 하나: 그 상자가 두를 데인 점들. solid = 속이 찬 다각형. 아니면 지나는 길이다 */
export interface Region {
  pts: Vec2[];
  solid: boolean;
}
export interface Told {
  regions: Region[];
  /** 두를 것이 하나도 없으면 그 까닭 */
  skip: Skip | null;
}
interface Docs {
  before: CadDocument;
  after: CadDocument;
}

/** 표의 자리로 옮기는 행렬 */
export function tableMatrix(e: Entity): Affine {
  if (e.type !== 'ACAD_TABLE' && e.type !== 'INSERT') return [1, 0, 0, 1, 0, 0];
  const u = e.type === 'ACAD_TABLE' ? (e as { direction?: { x: number; y: number } }).direction : null;
  const t = e.type === 'INSERT' ? e.rotation : u ? Math.atan2(u.y, u.x) : 0;
  return [Math.cos(t), Math.sin(t), -Math.sin(t), Math.cos(t), e.insert.x, e.insert.y];
}
const boxPts = (b: { minX: number; minY: number; maxX: number; maxY: number }): Region => ({ solid: true, pts: [{ x: b.minX, y: b.minY }, { x: b.maxX, y: b.minY }, { x: b.maxX, y: b.maxY }, { x: b.minX, y: b.maxY }] });
/** 객체 하나가 차지한 자리. 곡선은 지나는 점들이라 돌린 도면에서도 꼭 맞는다 */
export function regionOf(e: Entity, doc: CadDocument): Region | null {
  const path = e.type === 'XLINE' || e.type === 'RAY' || e.type === 'HATCH' ? null : entityPath(e);
  if (path?.pieces.length) return { solid: false, pts: path.pieces.flatMap(piecePts) };
  const b = entityBounds(e, doc);
  return b ? boxPts(b) : null;
}
const piecePts = (p: Piece): Vec2[] => (p.k === 'line' ? [pieceAt(p, 0), pieceAt(p, 1)] : flattenPiece(p, pieceSize(p) / 200).map(({ x, y }) => ({ x, y })));

/** 앞뒤의 토막에서 서로 같은 것을 뺀 나머지. 한 줄에 놓인 곧은 토막은 겹친 데를 뺀다 */
function restOf(own: readonly Piece[], other: readonly Piece[], tol: number): Region[] {
  const out: Region[] = [];
  const near = (a: Vec2, b: Vec2): boolean => Math.abs(a.x - b.x) <= tol && Math.abs(a.y - b.y) <= tol;
  for (const p of own) {
    const [a, m, b] = [0, 0.5, 1].map((t) => pieceAt(p, t)) as [Vec2, Vec2, Vec2];
    if (p.k !== 'line') {
      if (!other.some((q) => q.k === p.k && ((x, y, z) => near(m, y) && ((near(a, x) && near(b, z)) || (near(a, z) && near(b, x))))(pieceAt(q, 0), pieceAt(q, 0.5), pieceAt(q, 1)))) out.push({ solid: false, pts: piecePts(p) });
      continue;
    }
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    if (!(l > tol)) continue;
    const [ux, uy] = [(b.x - a.x) / l, (b.y - a.y) / l];
    const over = other.flatMap((q): [number, number][] => {
      if (q.k !== 'line') return [];
      const ends = [pieceAt(q, 0), pieceAt(q, 1)];
      if (ends.some((c) => Math.abs((c.x - a.x) * uy - (c.y - a.y) * ux) > tol)) return [];
      const [t0, t1] = ends.map((c) => (c.x - a.x) * ux + (c.y - a.y) * uy).sort((x, y) => x - y) as [number, number];
      return [[t0, t1]];
    }).sort((x, y) => x[0] - y[0]);
    let from = 0;
    for (const [t0, t1] of [...over, [l, l] as const]) {
      if (Math.min(t0, l) - from > tol) out.push({ solid: false, pts: [from, Math.min(t0, l)].map((t) => ({ x: a.x + ux * t, y: a.y + uy * t })) });
      from = Math.max(from, t1);
    }
  }
  return out;
}

export class Regions {
  /** 블록의 정의마다 그 안에서 바뀐 자리 */
  private readonly defs = new Map<string, Promise<Told>>();
  constructor(
    private readonly docs: Docs,
    private readonly options: CompareOptions,
    private readonly also: ReadonlySet<Skip>,
    /** 표제란과 개정 표의 객체인지 */
    private readonly titled: (e: Entity, tag?: string) => boolean = () => false,
  ) {}

  /** 두를 자리들. 두르지 않을 것이면 까닭 */
  async of(c: Change, depth = 0): Promise<Told> {
    const { before, after } = this.docs;
    const { before: b, after: a } = c;
    const e = (a ?? b)!;
    const none = (skip: Skip): Told => ({ regions: [], skip });
    if ([a, b].some((x, i) => x && (isCloud(x) || isTag(x, i ? before : after)))) return none('mark');
    const both = (): Region[] => [b && regionOf(b, before), a && regionOf(a, after)].flatMap((r) => (r ? [r] : []));
    if (c.kinds[0] === 'order') return this.titled(e) && !this.also.has('title') ? none('title') : this.also.has('order') ? { regions: both().slice(-1), skip: null } : none('order');
    if (e.type === 'INSERT' && a && b && c.kinds.every((k) => k === 'attr')) {
      const boxes = this.attribs(b as InsertEntity, a as InsertEntity);
      const own = boxes.filter((x) => !this.titled(e, x.tag));
      return own.length || !boxes.length ? { regions: own.length ? own.flatMap((x) => x.at) : both(), skip: null } : this.also.has('title') ? { regions: boxes.flatMap((x) => x.at), skip: null } : none('title');
    }
    if (this.titled(e) && !this.also.has('title')) return none('title');
    if (!a || !b) return e.type === 'HATCH' && !this.also.has('hatch') ? none('hatch') : { regions: both(), skip: null };
    if (a.type === 'DIMENSION' && b.type === 'DIMENSION') {
      const same = dimDisplayText(after, a).text === dimDisplayText(before, b).text;
      if (same && !this.also.has('dim')) return none('dim');
      return { regions: [this.dimText(b, before), this.dimText(a, after)].flatMap((r) => (r ? [r] : [])), skip: null };
    }
    if (a.type === 'HATCH' && !this.also.has('hatch')) return none('hatch');
    if (c.kinds.every((k) => k === 'prop')) {
      // 도면층을 옮기면 ByLayer의 색과 선종류도 달라 보인다: 제 값이 그대로면 도면층만 바뀐 것이다
      const own = (x: Entity): string => JSON.stringify([x.color, tableKey(x.linetype), x.lineweight, x.ltscale, x.transparency]);
      const only = tableKey(a.layer) !== tableKey(b.layer) && own(a) === own(b) ? 'layer' : 'prop';
      return this.also.has(only) ? { regions: both().slice(-1), skip: null } : none(only);
    }
    if (a.type === 'INSERT' && b.type === 'INSERT' && c.kinds.every((k) => k === 'block' || k === 'attr' || k === 'prop') && tableKey(a.block) === tableKey(b.block) && depth < 8) {
      const inner = await this.inside(tableKey(a.block), depth);
      const attrs = this.attribs(b, a).filter((x) => !this.titled(a, x.tag));
      if (inner.regions.length || attrs.length) return { regions: [...this.placed(a, inner.regions), ...attrs.flatMap((x) => x.at)], skip: null };
      if (inner.skip) return none(inner.skip);
    }
    if (isEditableTable(a) && isEditableTable(b)) {
      const cells = this.cells(b, a);
      if (cells?.length) return { regions: cells, skip: null };
    }
    const [p, q] = [a.type === b.type || (/LINE$/.test(a.type) && /LINE$/.test(b.type)) ? entityPath(b) : null, entityPath(a)];
    // 통째로 옮기거나 돌린 것은 옛 자리와 새 자리를 다: 겹친 변을 빼면 양 끝의 토막만 남는다
    if (p && q && !c.motion && a.type !== 'XLINE' && a.type !== 'RAY') {
      const tol = 10 ** -this.options.tolerance + 1e-9 * p.pieces.reduce((m, x) => Math.max(m, Math.abs(pieceAt(x, 0).x), Math.abs(pieceAt(x, 0).y)), 0);
      const out = [...restOf(p.pieces, q.pieces, tol), ...restOf(q.pieces, p.pieces, tol)];
      if (out.length) return { regions: out, skip: null };
    }
    return { regions: both(), skip: null };
  }

  /** 글이 바뀐 속성마다의 자리 */
  private attribs(b: InsertEntity, a: InsertEntity): { tag: string; at: Region[] }[] {
    const { before, after } = this.docs;
    const nth = (l: InsertEntity['attribs']): Map<string, InsertEntity['attribs'][number]> => {
      const n = new Map<string, number>();
      return new Map(l.map((x) => ((k, i) => (n.set(k, i + 1), [`${k}\n${i}`, x] as const))(tableKey(x.tag), n.get(tableKey(x.tag)) ?? 0)));
    };
    const [old, now] = [nth(b.attribs), nth(a.attribs)];
    const box = (x: InsertEntity['attribs'][number] | undefined, doc: CadDocument): Region[] => (!x || x.attFlags & 1 || !x.text.trim() ? [] : ((r) => (r ? [r] : []))(regionOf(x, doc)));
    return [...new Set([...old.keys(), ...now.keys()])].flatMap((k) => {
      const [x, y] = [old.get(k), now.get(k)];
      if ((x?.mtext?.text ?? x?.text ?? '') === (y?.mtext?.text ?? y?.text ?? '')) return [];
      const at = [...box(x, before), ...box(y, after)];
      return at.length ? [{ tag: k.split('\n')[0]!, at }] : [];
    });
  }

  /** 블록의 정의 안에서 바뀐 자리(정의의 좌표) */
  private inside(key: string, depth: number): Promise<Told> {
    let p = this.defs.get(key);
    if (!p) this.defs.set(key, (p = this.compare(key, depth)));
    return p;
  }
  private async compare(key: string, depth: number): Promise<Told> {
    const { before, after } = this.docs;
    if (!before.blocks.has(key) || !after.blocks.has(key)) return { regions: [], skip: null };
    const [b, a] = [spaceAsModel(before, key), spaceAsModel(after, key)];
    const r = compareDrawings(a, b, this.options);
    const list = await listChanges({ before: b, after: a, onlyBefore: r.onlyCompare, onlyAfter: r.onlyCurrent, renamed: r.renamed.map(([x, y]) => [y, x] as const), options: { ...this.options, hiddenLayer: hiddenLayers(a, b) ?? (() => false) } });
    const told = await Promise.all(list.map((c) => this.of(c, depth + 1)));
    const regions = told.flatMap((t) => t.regions);
    return { regions, skip: regions.length ? null : (told.find((t) => t.skip)?.skip ?? null) };
  }
  /** 놓인 곳마다. 줄과 칸으로 되풀이해 놓은 것도 */
  private placed(e: InsertEntity, list: readonly Region[]): Region[] {
    if (!list.length) return [];
    const m = placementMatrix(this.docs.after.blocks.get(tableKey(e.block))!.basePoint, e);
    const out: Region[] = [];
    const [c, s] = [Math.cos(e.rotation), Math.sin(e.rotation)];
    const [cols, rows] = [Math.max(1, e.columnCount), Math.max(1, e.rowCount)];
    for (let i = 0; i < cols; i++)
      for (let j = 0; j < rows; j++) {
        const [dx, dy] = [i * e.columnSpacing, j * e.rowSpacing];
        const at: Affine = i || j ? affMul(affTranslate(dx * c - dy * s, dx * s + dy * c), m as Affine) : (m as Affine);
        for (const r of list) out.push({ solid: r.solid, pts: r.pts.map((p) => affApply(at, p)) });
      }
    return out;
  }

  /** 값을 적은 자리. 그림 블록이 없으면 치수 전체 */
  private dimText(d: Extract<Entity, { type: 'DIMENSION' }>, doc: CadDocument): Region | null {
    const text = doc.blocks.get(tableKey(d.block ?? ''))?.entities.filter((x) => x.type === 'MTEXT' || x.type === 'TEXT') ?? [];
    const own = text.flatMap((x) => regionOf(x, doc)?.pts ?? []);
    return own.length ? boxPts({ minX: Math.min(...own.map((p) => p.x)), minY: Math.min(...own.map((p) => p.y)), maxX: Math.max(...own.map((p) => p.x)), maxY: Math.max(...own.map((p) => p.y)) }) : regionOf(d, doc);
  }

  /** 줄과 열이 같은 표에서 글이 바뀐 칸들 */
  private cells(b: Entity, a: Entity): Region[] | null {
    const { before, after } = this.docs;
    const [x, y] = [isEditableTable(b) && readTable(b, before), isEditableTable(a) && readTable(a, after)];
    if (!x || !y || x.data.rows !== y.data.rows || x.data.cols !== y.data.cols) return null;
    const out: Region[] = [];
    const m = tableMatrix(a);
    for (let r = 0; r < y.data.rows; r++)
      for (let c = 0; c < y.data.cols; c++) {
        if (getText(x.data, r, c) === getText(y.data, r, c)) continue;
        const q = cellRect(y.data, r, c, y.style.flow);
        out.push({ solid: true, pts: [[q.x0, q.y0], [q.x1, q.y0], [q.x1, q.y1], [q.x0, q.y1]].map(([u, v]) => affApply(m, { x: u!, y: v! })) });
      }
    return out;
  }
}
